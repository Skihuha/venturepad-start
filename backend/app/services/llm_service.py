import os
import asyncio
from typing import Dict, Any, List, Optional

import httpx
from openai import AsyncOpenAI
from anthropic import AsyncAnthropic

from app.config import settings

try:
    import google.generativeai as genai
    _GEMINI_AVAILABLE = True
except ImportError:
    _GEMINI_AVAILABLE = False


# ── Circuit breaker ──────────────────────────────────────────────────────────
# Billing/quota exhaustion (out of credits, rate-limited) doesn't self-resolve
# within a request's lifetime, so retrying that same provider on every
# subsequent call just burns a network round trip for a guaranteed failure —
# this happened for real: every provider being exhausted simultaneously meant
# every single request paid for 5 doomed HTTP calls before finally erroring.
# Tripping the circuit skips straight past a known-dead provider, and emails
# an admin the first time it trips so exhaustion gets noticed immediately
# instead of being discovered by a user complaint.
_CIRCUIT_TTL_SECONDS = 300  # 5 min — cheap to re-check after a human could plausibly have topped up credits

_TERMINAL_ERROR_MARKERS = (
    "credit balance", "insufficient_quota", "insufficient balance",
    "credit_balance_exhausted", "quota exceeded", "rate_limit_exceeded",
    "no credits remaining", "exceeded your current quota",
)


def _looks_terminal(error_str: str) -> bool:
    low = error_str.lower()
    return any(m in low for m in _TERMINAL_ERROR_MARKERS)


async def _circuit_open(provider: str) -> bool:
    from app.services.cache_service import cache
    return bool(await cache.get(f"llm_circuit_open:{provider}"))


async def _trip_circuit_if_terminal(provider: str, error_str: str) -> None:
    if not _looks_terminal(error_str):
        return
    from app.services.cache_service import cache
    key = f"llm_circuit_open:{provider}"
    already_open = bool(await cache.get(key))
    await cache.set(key, "1", ttl=_CIRCUIT_TTL_SECONDS)
    if not already_open:
        print(f"[LLM CIRCUIT] {provider} circuit OPENED for {_CIRCUIT_TTL_SECONDS}s — {error_str[:300]}", flush=True)
        # Admin email alert disabled for now — with every provider currently
        # out of credits, this fires once per provider per 5-minute window,
        # which is just noise until at least one provider gets funded. The
        # skip-known-dead-provider behavior above (the actual latency win)
        # stays active either way. Re-enable by uncommenting the line below.
        # asyncio.create_task(_alert_admin_circuit_open(provider, error_str))


async def _alert_admin_circuit_open(provider: str, error_str: str) -> None:
    try:
        admin_email = (settings.RESEND_REPLY_TO_EMAIL or "").strip()
        if not admin_email:
            return
        from app.services.resend_service import send_email
        await send_email(
            admin_email,
            f"[VenturePrep] LLM provider down: {provider}",
            f"<p><b>{provider}</b> just failed with what looks like a billing/quota error and has "
            f"been temporarily taken out of the fallback rotation for {_CIRCUIT_TTL_SECONDS // 60} minutes.</p>"
            f"<p>Error: {error_str[:500]}</p>",
        )
    except Exception:
        pass


# ═══════════════════════════════════════════════════════════════════
# FILE: llm_service.py
# PURPOSE: Multi-provider LLM wrapper — Claude, Gemini, GPT, DeepSeek, Groq with fallback chain
# KEY SECTIONS: (grep "SECTION:" to find line numbers)
#   • LLMService.__init__ (provider client setup)
#   • generate_chat_response() — Gemini branch
#   • generate_chat_response() — Claude branch
#   • generate_chat_response() — DeepSeek branch
#   • generate_chat_response() — Groq branch
#   • generate_chat_response() — OpenAI fallback
#   • _gemini_response() helper
#   • generate_with_fallback()
#   • generate_structured_report()
#   • extract_founder_dna()
#   • extract_founder_voice()
# EXTERNAL DEPS: anthropic, openai (AsyncOpenAI), google.generativeai, app.config.settings
# ═══════════════════════════════════════════════════════════════════

class LLMService:
    # ── SECTION: LLMService.__init__ ─────────────────────────────────────────
    def __init__(self):
        self.openai_client = None
        if settings.OPENAI_API_KEY and settings.OPENAI_API_KEY not in ("", "placeholder"):
            self.openai_client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)

        self.anthropic_client = None
        if settings.ANTHROPIC_API_KEY and settings.ANTHROPIC_API_KEY not in ("", "placeholder"):
            self.anthropic_client = AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)

        self.gemini_configured = False
        if _GEMINI_AVAILABLE and settings.GEMINI_API_KEY and settings.GEMINI_API_KEY not in ("", "placeholder"):
            genai.configure(api_key=settings.GEMINI_API_KEY)
            self.gemini_configured = True

        self.deepseek_client = None
        if hasattr(settings, "DEEPSEEK_API_KEY") and settings.DEEPSEEK_API_KEY and settings.DEEPSEEK_API_KEY not in ("", "placeholder"):
            self.deepseek_client = AsyncOpenAI(
                api_key=settings.DEEPSEEK_API_KEY,
                base_url="https://api.deepseek.com",
            )

        self.groq_client = None
        if hasattr(settings, "GROQ_API_KEY") and settings.GROQ_API_KEY and settings.GROQ_API_KEY not in ("", "placeholder"):
            self.groq_client = AsyncOpenAI(
                api_key=settings.GROQ_API_KEY,
                base_url="https://api.groq.com/openai/v1",
            )

    # ── SECTION: generate_chat_response() — provider routing ─────────────────
    async def generate_chat_response(
        self,
        messages: List[Dict],
        system_prompt: str = "",
        model: str = "claude-sonnet-4-5",
        temperature: float = 0.7,
        timeout: float = 120.0,
        max_tokens: int = 4096,
    ) -> str:
        """
        Generic wrapper to handle chat responses from multiple providers.
        Supports: Claude (anthropic), Gemini (google), GPT (openai).
        `timeout` is a per-request httpx-level timeout (seconds).
        """
        # ── SECTION: generate_chat_response() — Gemini branch ────────────────
        if "gemini" in model.lower():
            return await self._gemini_response(messages, system_prompt, model, temperature, timeout)

        # ── SECTION: generate_chat_response() — Claude branch ────────────────
        if "claude" in model.lower():
            if not self.anthropic_client:
                return "Mock Anthropic Response (API Key Not Configured)"
            try:
                if await _circuit_open("anthropic"):
                    raise RuntimeError("Anthropic circuit open — known billing/quota exhaustion, skipping the doomed call")
                response = await self.anthropic_client.messages.create(
                    model=model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    system=system_prompt,
                    messages=messages,
                    timeout=timeout,
                )
                return response.content[0].text
            except Exception as e:
                print(f"[LLM FALLBACK] Claude failed or timed out: {e}. Falling back to Groq.", flush=True)
                await _trip_circuit_if_terminal("anthropic", str(e))
                # Groq first — fastest inference, cheapest to retry. If it's also
                # down (rate-limited, quota exhausted, etc.) cascade through the
                # other configured providers instead of giving up — previously
                # this branch only ever tried Groq and raised even when Gemini/
                # DeepSeek/OpenAI keys were configured and available.
                last_error: Exception = e

                if self.groq_client and not await _circuit_open("groq"):
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.groq_client.chat.completions.create(
                            model="openai/gpt-oss-120b",
                            messages=api_messages,
                            temperature=temperature,
                            timeout=timeout,
                        )
                        return response.choices[0].message.content
                    except Exception as groq_e:
                        print(f"[LLM FALLBACK] Groq also failed: {groq_e}. Falling back to Gemini.", flush=True)
                        await _trip_circuit_if_terminal("groq", str(groq_e))
                        last_error = groq_e
                elif self.groq_client:
                    print("[LLM FALLBACK] Groq circuit open, skipping. Falling back to Gemini.", flush=True)

                if self.gemini_configured and not await _circuit_open("gemini"):
                    try:
                        return await self._gemini_response(messages, system_prompt, "gemini-1.5-flash", temperature, timeout)
                    except Exception as gemini_e:
                        print(f"[LLM FALLBACK] Gemini also failed: {gemini_e}. Falling back to DeepSeek.", flush=True)
                        await _trip_circuit_if_terminal("gemini", str(gemini_e))
                        last_error = gemini_e
                elif self.gemini_configured:
                    print("[LLM FALLBACK] Gemini circuit open, skipping. Falling back to DeepSeek.", flush=True)

                if self.deepseek_client and not await _circuit_open("deepseek"):
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.deepseek_client.chat.completions.create(
                            model="deepseek-chat",
                            messages=api_messages,
                            temperature=temperature,
                            timeout=timeout,
                        )
                        return response.choices[0].message.content
                    except Exception as deepseek_e:
                        print(f"[LLM FALLBACK] DeepSeek also failed: {deepseek_e}. Falling back to OpenAI.", flush=True)
                        await _trip_circuit_if_terminal("deepseek", str(deepseek_e))
                        last_error = deepseek_e
                elif self.deepseek_client:
                    print("[LLM FALLBACK] DeepSeek circuit open, skipping. Falling back to OpenAI.", flush=True)

                if self.openai_client and not await _circuit_open("openai"):
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.openai_client.chat.completions.create(
                            model="gpt-4o",
                            messages=api_messages,
                            temperature=temperature,
                            timeout=timeout,
                        )
                        return response.choices[0].message.content
                    except Exception as openai_e:
                        print(f"[LLM FALLBACK] OpenAI also failed: {openai_e}. All providers exhausted.", flush=True)
                        await _trip_circuit_if_terminal("openai", str(openai_e))
                        last_error = openai_e
                elif self.openai_client:
                    print("[LLM FALLBACK] OpenAI circuit open. All providers exhausted or skipped.", flush=True)

                raise last_error

        # ── SECTION: generate_chat_response() — DeepSeek branch ──────────────
        # DeepSeek
        if "deepseek" in model.lower():
            if not self.deepseek_client:
                return "Mock DeepSeek Response (API Key Not Configured)"
            api_messages = [{"role": "system", "content": system_prompt}] + messages
            response = await self.deepseek_client.chat.completions.create(
                model=model,
                messages=api_messages,
                temperature=temperature,
                timeout=timeout,
            )
            return response.choices[0].message.content

        # ── SECTION: generate_chat_response() — Groq branch ──────────────────
        # Groq — fastest inference (250–500 tok/s), primary for live sim turns
        if "groq" in model.lower() or model.startswith("llama") or model.startswith("mixtral") or model.startswith("openai/gpt-oss"):
            if not self.groq_client:
                return "Mock Groq Response (API Key Not Configured)"
            api_messages = [{"role": "system", "content": system_prompt}] + messages
            response = await self.groq_client.chat.completions.create(
                model=model,
                messages=api_messages,
                temperature=temperature,
                max_tokens=max_tokens,
                timeout=timeout,
            )
            return response.choices[0].message.content

        # ── SECTION: generate_chat_response() — OpenAI fallback ──────────────
        # OpenAI fallback
        if not self.openai_client:
            return "Mock OpenAI Response (API Key Not Configured)"
        api_messages = [{"role": "system", "content": system_prompt}] + messages
        response = await self.openai_client.chat.completions.create(
            model=model,
            messages=api_messages,
            temperature=temperature,
            timeout=timeout,
        )
        return response.choices[0].message.content

    # ── SECTION: _gemini_response() helper ───────────────────────────────────
    async def _gemini_response(
        self,
        messages: List[Dict],
        system_prompt: str,
        model: str,
        temperature: float,
        timeout: float,
    ) -> str:
        """Call Gemini generative model. Runs in thread to support sync SDK."""
        if not _GEMINI_AVAILABLE or not self.gemini_configured:
            return "Mock Gemini Response (API Key Not Configured)"

        # Map model alias to real Gemini model name. Google retires specific
        # version numbers fast in this account's timeline — gemini-1.5-flash
        # was retired, then the gemini-2.0-flash this map was updated to point
        # at got retired too, within the same session. Pointing at Google's
        # own "-latest" aliases (confirmed live via a real generate_content
        # call, not just list_models) means this map shouldn't need another
        # manual fix on the next deprecation — Google keeps the alias current.
        model_map = {
            "gemini": "gemini-flash-latest",
            "gemini-flash": "gemini-flash-latest",
            "gemini-pro": "gemini-pro-latest",
            "gemini-1.5-pro": "gemini-pro-latest",
            "gemini-1.5-flash": "gemini-flash-latest",
            "gemini-2.0-flash": "gemini-flash-latest",
            "gemini-2.5-flash": "gemini-flash-latest",
            "gemini-2.5-pro": "gemini-pro-latest",
        }
        real_model = model_map.get(model.lower(), "gemini-flash-latest")

        def _sync_call():
            gm = genai.GenerativeModel(
                model_name=real_model,
                system_instruction=system_prompt if system_prompt else None,
                generation_config=genai.GenerationConfig(
                    temperature=temperature,
                    max_output_tokens=4096,
                ),
            )
            # Convert OpenAI-style messages to Gemini format
            history = []
            for i, msg in enumerate(messages[:-1]):
                role = "user" if msg["role"] == "user" else "model"
                content = msg["content"]
                if isinstance(content, list):
                    # multimodal — extract text parts only
                    content = " ".join(p.get("text", "") for p in content if isinstance(p, dict))
                history.append({"role": role, "parts": [content]})

            last_msg = messages[-1]
            last_content = last_msg["content"]
            if isinstance(last_content, list):
                last_content = " ".join(p.get("text", "") for p in last_content if isinstance(p, dict))

            if history:
                chat = gm.start_chat(history=history)
                response = chat.send_message(last_content)
            else:
                response = gm.generate_content(last_content)

            return response.text

        try:
            result = await asyncio.wait_for(
                asyncio.get_event_loop().run_in_executor(None, _sync_call),
                timeout=timeout,
            )
            return result
        except Exception as e:
            raise RuntimeError(f"Gemini API error: {e}") from e

    async def stream_chat_response(
        self,
        messages: List[Dict],
        system_prompt: str = "",
        model: str = "openai/gpt-oss-20b",
        temperature: float = 0.7,
        max_tokens: int = 400,
    ):
        """
        Stream response tokens chunk-by-chunk for live interactive turns.
        Supports Groq (fastest, 250-500 tok/s), DeepSeek, and OpenAI.
        Yields string token chunks.
        """
        api_messages = ([{"role": "system", "content": system_prompt}] if system_prompt else []) + messages

        client = None
        target_model = model
        if self.groq_client and ("groq" in model.lower() or model.startswith("openai/gpt-oss") or model.startswith("llama")):
            client = self.groq_client
            target_model = model
        elif self.deepseek_client and "deepseek" in model.lower():
            client = self.deepseek_client
            target_model = "deepseek-chat"
        elif self.openai_client:
            client = self.openai_client
            target_model = "gpt-4o-mini"
        elif self.groq_client:
            client = self.groq_client
            target_model = "openai/gpt-oss-20b"

        if not client:
            yield "I understand. Let's look deeper into that."
            return

        try:
            stream = await client.chat.completions.create(
                model=target_model,
                messages=api_messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=True,
            )
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta:
                    delta = chunk.choices[0].delta
                    # Handle both standard content and reasoning/analysis tokens
                    text_chunk = delta.content or getattr(delta, "reasoning", None)
                    if text_chunk:
                        yield text_chunk
        except Exception as e:
            print(f"[STREAM_ERROR] {e}")
            yield "Let's explore your business model in more detail."

    # ── SECTION: generate_with_fallback() ────────────────────────────────────
    async def generate_with_fallback(
        self,
        messages: List[Dict],
        system_prompt: str = "",
        temperature: float = 0.7,
        timeout: float = 120.0,
        max_tokens: int = 4096,
    ) -> str:
        """
        Fallback chain:
        1. Claude 3.5 Sonnet
        2. Claude 3 Haiku (cheaper fallback)
        3. Gemini 1.5 Flash
        4. Groq (Llama 3.3)
        5. DeepSeek
        """
        # 1. Claude 3.5 Sonnet
        if self.anthropic_client:
            try:
                return await self.generate_chat_response(
                    messages=messages,
                    system_prompt=system_prompt,
                    model="claude-sonnet-4-5",
                    temperature=temperature,
                    timeout=timeout,
                    max_tokens=max_tokens,
                )
            except Exception as e:
                print(f"Claude Sonnet failed: {e}")

        # 2. Claude 3 Haiku
        if self.anthropic_client:
            try:
                return await self.generate_chat_response(
                    messages=messages,
                    system_prompt=system_prompt,
                    model="claude-haiku-4-5",
                    temperature=temperature,
                    timeout=timeout,
                    max_tokens=max_tokens,
                )
            except Exception as e:
                print(f"Claude Haiku failed: {e}")

        # 3. Gemini 1.5 Flash
        if self.gemini_configured:
            try:
                return await self.generate_chat_response(
                    messages=messages,
                    system_prompt=system_prompt,
                    model="gemini-1.5-flash",
                    temperature=temperature,
                    timeout=timeout,
                    max_tokens=max_tokens,
                )
            except Exception as e:
                print(f"Gemini failed: {e}")

        # 4. Groq
        if self.groq_client:
            try:
                return await self.generate_chat_response(
                    messages=messages,
                    system_prompt=system_prompt,
                    model="openai/gpt-oss-120b",
                    temperature=temperature,
                    timeout=timeout,
                    max_tokens=max_tokens,
                )
            except Exception as e:
                print(f"Groq failed: {e}")

        # 5. DeepSeek
        if self.deepseek_client:
            try:
                return await self.generate_chat_response(
                    messages=messages,
                    system_prompt=system_prompt,
                    model="deepseek-chat",
                    temperature=temperature,
                    timeout=timeout,
                    max_tokens=max_tokens,
                )
            except Exception as e:
                print(f"DeepSeek failed: {e}")

        raise RuntimeError("All LLM fallback providers failed or are not configured.")


    # ── SECTION: generate_structured_report() ────────────────────────────────
    async def generate_structured_report(
        self, data_context: str, template: str, system_prompt: str = ""
    ) -> str:
        """Generate a structured JSON report. Prefers Claude, falls back to DeepSeek -> Gemini -> Groq."""
        if not system_prompt:
            system_prompt = (
                "You are an expert venture capital analyst compiling a comprehensive founder report. "
                f"Ensure the output strictly follows the required JSON format:\n\n{template}"
            )
        else:
            system_prompt += f"\n\nOutput must strictly follow this JSON template:\n{template}"

        messages = [{"role": "user", "content": f"Here is the founder assessment data to analyze:\n{data_context}"}]

        if self.anthropic_client:
            try:
                return await self.generate_chat_response(
                    messages, system_prompt=system_prompt, model="claude-sonnet-4-5"
                )
            except Exception as e:
                print(f"Claude failed, falling back: {e}")

        return await self.generate_with_fallback(messages, system_prompt=system_prompt)

    # ── SECTION: extract_founder_dna() ───────────────────────────────────────
    async def extract_founder_dna(self, content: str) -> str:
        """
        Extract structured Founder DNA from unstructured inputs (decks, answers).
        Uses the specialized extraction prompt provided by the user.
        """
        system_prompt = """
You are a data extraction system designed to convert unstructured startup information into a clean, structured founder DNA repository.

TASK:
Extract ONLY factual, explicitly stated information and map it into the schema below.

RULES:
* Do NOT infer or guess missing information
* If a field is not clearly stated, return null
* If multiple conflicting values exist, return the most recent or most repeated and flag conflict
* Keep answers concise and structured
* Numbers must be normalized (e.g. "$10k/month" → 10000 monthly)

OUTPUT SCHEMA (JSON ONLY):
{
"company_name": "",
"problem": "",
"solution": "",
"target_market": "",
"business_model": "",
"traction": "",
"revenue_monthly": number|null,
"growth_rate": "",
"team": "",
"fundraising_ask_usd": number|null,
"use_of_funds": "",
"geography": "",
"sector": "",
"stage": "",
"risks_or_gaps": []
}

Include source_map for transparency.
"""
        messages = [{"role": "user", "content": f"INPUT STARTUP DATA:\n{content}"}]
        
        # Prefer Claude, then fall back
        if self.anthropic_client:
            try:
                return await self.generate_chat_response(messages, system_prompt=system_prompt, model="claude-sonnet-4-5")
            except Exception as e:
                print(f"Claude failed for extract_founder_dna: {e}")
        return await self.generate_with_fallback(messages, system_prompt=system_prompt)


    # ── SECTION: extract_founder_voice() ─────────────────────────────────────
    async def extract_founder_voice(self, content: str) -> str:
        """
        Generate a consistent founder voice profile from writing samples & answers.
        Uses the voice profiling prompt provided by the user.
        """
        system_prompt = """
You are a voice profiling system that defines how a founder communicates.

TASK:
Generate a consistent voice profile that can be used to rewrite application answers.

RULES:
* Prioritize direct answers over documents
* Do NOT invent personality traits not supported by input
* Keep output structured and reusable

OUTPUT (JSON ONLY):
{
"tone": "bold | analytical | inspirational | pragmatic",
"style": "storytelling | direct | technical",
"formality": "low | medium | high",
"sentence_style": "short | medium | long",
"key_phrases": [],
"avoid": [],
"example_paragraph": ""
}

Demonstrate how this founder naturally communicates their startup in the example.
"""
        messages = [{"role": "user", "content": f"INPUT WRITING SAMPLES / ANSWERS:\n{content}"}]
        
        # Prefer Claude, then fall back
        if self.anthropic_client:
            try:
                return await self.generate_chat_response(messages, system_prompt=system_prompt, model="claude-sonnet-4-5")
            except Exception as e:
                print(f"Claude failed for extract_founder_voice: {e}")
        return await self.generate_with_fallback(messages, system_prompt=system_prompt)

llm_service = LLMService()
