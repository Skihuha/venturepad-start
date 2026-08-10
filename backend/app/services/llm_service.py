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
                # Groq first — fastest inference, cheapest to retry. If it's also
                # down (rate-limited, quota exhausted, etc.) cascade through the
                # other configured providers instead of giving up — previously
                # this branch only ever tried Groq and raised even when Gemini/
                # DeepSeek/OpenAI keys were configured and available.
                last_error: Exception = e
                if self.groq_client:
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.groq_client.chat.completions.create(
                            model="llama-3.3-70b-versatile",
                            messages=api_messages,
                            temperature=temperature,
                        )
                        return response.choices[0].message.content
                    except Exception as groq_e:
                        print(f"[LLM FALLBACK] Groq also failed: {groq_e}. Falling back to Gemini.", flush=True)
                        last_error = groq_e

                if self.gemini_configured:
                    try:
                        return await self._gemini_response(messages, system_prompt, "gemini-1.5-flash", temperature, timeout)
                    except Exception as gemini_e:
                        print(f"[LLM FALLBACK] Gemini also failed: {gemini_e}. Falling back to DeepSeek.", flush=True)
                        last_error = gemini_e

                if self.deepseek_client:
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.deepseek_client.chat.completions.create(
                            model="deepseek-chat",
                            messages=api_messages,
                            temperature=temperature,
                        )
                        return response.choices[0].message.content
                    except Exception as deepseek_e:
                        print(f"[LLM FALLBACK] DeepSeek also failed: {deepseek_e}. Falling back to OpenAI.", flush=True)
                        last_error = deepseek_e

                if self.openai_client:
                    api_messages = [{"role": "system", "content": system_prompt}] + messages
                    try:
                        response = await self.openai_client.chat.completions.create(
                            model="gpt-4o",
                            messages=api_messages,
                            temperature=temperature,
                        )
                        return response.choices[0].message.content
                    except Exception as openai_e:
                        print(f"[LLM FALLBACK] OpenAI also failed: {openai_e}. All providers exhausted.", flush=True)
                        last_error = openai_e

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
            )
            return response.choices[0].message.content

        # ── SECTION: generate_chat_response() — Groq branch ──────────────────
        # Groq — fastest inference (250–500 tok/s), primary for live sim turns
        if "groq" in model.lower() or model.startswith("llama") or model.startswith("mixtral"):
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

        # Map model alias to real Gemini model name. Google fully retired the
        # 1.5 series for this API key (confirmed via genai.list_models() —
        # gemini-1.5-flash/pro 404 with "not found for API version v1beta"),
        # so every alias below now resolves to a current, non-preview model.
        # Old callers passing "gemini-1.5-flash" etc. directly still work —
        # only the resolved target changed.
        model_map = {
            "gemini": "gemini-2.0-flash",
            "gemini-flash": "gemini-2.0-flash",
            "gemini-pro": "gemini-2.5-pro",
            "gemini-1.5-pro": "gemini-2.5-pro",
            "gemini-1.5-flash": "gemini-2.0-flash",
            "gemini-2.0-flash": "gemini-2.0-flash",
            "gemini-2.5-flash": "gemini-2.5-flash",
            "gemini-2.5-pro": "gemini-2.5-pro",
        }
        real_model = model_map.get(model.lower(), "gemini-2.0-flash")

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
                    model="llama-3.3-70b-versatile",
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
