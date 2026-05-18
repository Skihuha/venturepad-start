import json
import os

questions_path = r"c:\Users\Admin\Documents\VprepClaude\backend\agents\agent0\questions.json"

new_data = {
  "version": "6.0",
  "stages": {
    "idea": {
      "levels": [
        {
          "level": 1,
          "label": "The Conception",
          "emoji": "💡",
          "tagline": "How do you navigate the blank canvas?",
          "description": "Before a single line of code, your instincts and conviction determine your trajectory. Every approach here is valid; pick the one you would actually do.",
          "questions": [
            {
              "id": 101,
              "level": 1,
              "text": "You need to acquire your first 100 passionate users. Which approach do you instinctively take?",
              "choices": [
                { "id": "a", "label": "Hand-to-hand combat: I manually find and onboard them one-by-one, doing things that don't scale.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "Community first: I build an audience or Discord around the problem before pitching the product.", "weight": 4, "archetype_signal": "community_catalyst" },
                { "id": "c", "label": "Engineering as marketing: I build a free, viral mini-tool that naturally attracts my exact target audience.", "weight": 4, "archetype_signal": "builder" },
                { "id": "d", "label": "Strategic partnerships: I find one existing platform with my audience and integrate or partner with them.", "weight": 4, "archetype_signal": "strategist" }
              ]
            },
            {
              "id": 102,
              "level": 1,
              "text": "You are designing your MVP. You have 4 weeks. What is your core focus?",
              "choices": [
                { "id": "a", "label": "Speed to market: I launch a highly embarrassing, barely functional version just to get immediate failure data.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "Deep architecture: I spend 3 weeks making sure the backend scales, so we don't have to rewrite it next month.", "weight": 4, "archetype_signal": "builder" },
                { "id": "c", "label": "Design & Brand: The product must look premium and distinct from day one, or users won't trust it.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "d", "label": "Manual concierge: I don't build software at all. I serve the first 10 customers using spreadsheets and Zapier.", "weight": 4, "archetype_signal": "operator" }
              ]
            },
            {
              "id": 103,
              "level": 1,
              "text": "A well-funded competitor announces they are entering your exact space tomorrow. Your first move?",
              "choices": [
                { "id": "a", "label": "Go on the offensive. Start aggressively poaching their unhappy early users.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "Double down on our specific niche. We own a wedge they are too big to care about.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "c", "label": "Ignore them completely. Our long-term vision is fundamentally different.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "d", "label": "Study their product launch carefully and identify the exact UX gaps they missed.", "weight": 4, "archetype_signal": "operator" }
              ]
            }
          ]
        },
        {
          "level": 2,
          "label": "The Pushback",
          "emoji": "🔥",
          "tagline": "How do you defend your logic?",
          "description": "We've analyzed your instincts. Now, let's see how you hold up under pressure.",
          "questions": [
            {
              "id": 999,
              "level": 2,
              "is_open_ended": true,
              "is_dynamic_pushback": true,
              "text": "Generating dynamic pushback...",
              "humor_note": "Answer in exactly one sentence.",
              "choices": []
            }
          ]
        }
      ]
    },
    "mvp": {
      "levels": [
        {
          "level": 1,
          "label": "The Reality Check",
          "emoji": "🛠️",
          "tagline": "First contact with the market.",
          "description": "Your MVP is live. Users are real people, not hypotheses. Every move here is valid, but defines your culture.",
          "questions": [
            {
              "id": 201,
              "level": 1,
              "text": "Your MVP is live. 50 signups, but 35 left immediately. What is your response?",
              "choices": [
                { "id": "a", "label": "Call the 35 who left immediately to hear the brutal truth directly.", "weight": 4, "archetype_signal": "missionary" },
                { "id": "b", "label": "Study the 15 who stayed. Double down on whatever they loved.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "c", "label": "Look at the analytics funnel to find the exact UI step where they dropped off.", "weight": 4, "archetype_signal": "operator" },
                { "id": "d", "label": "Ship a massive update based on my gut instinct of what was missing.", "weight": 4, "archetype_signal": "builder" }
              ]
            },
            {
              "id": 202,
              "level": 1,
              "text": "You have to cut 50% of your features to meet your launch deadline. How do you choose?",
              "choices": [
                { "id": "a", "label": "Keep only the features that actually generate revenue today.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "Keep only the features that differentiate us from the incumbent.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "c", "label": "Keep only the features that our most active beta users requested.", "weight": 4, "archetype_signal": "community_catalyst" },
                { "id": "d", "label": "Keep only the core mechanism that proves the long-term technological vision.", "weight": 4, "archetype_signal": "visionary" }
              ]
            },
            {
              "id": 203,
              "level": 1,
              "text": "An early user complains publicly on Twitter about a bug. Your immediate reaction?",
              "choices": [
                { "id": "a", "label": "Reply publicly, own the mistake, and transparently explain why it happened.", "weight": 4, "archetype_signal": "missionary" },
                { "id": "b", "label": "DM them immediately, fix the bug in 10 minutes, and ask them to test it.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "c", "label": "Log the bug in Jira, prioritize it for the next sprint based on severity.", "weight": 4, "archetype_signal": "operator" },
                { "id": "d", "label": "Reach out and offer them a free month to convert them into an evangelist.", "weight": 4, "archetype_signal": "strategist" }
              ]
            }
          ]
        },
        {
          "level": 2,
          "label": "The Pushback",
          "emoji": "🔥",
          "tagline": "How do you defend your logic?",
          "description": "We've analyzed your instincts. Now, let's see how you hold up under pressure.",
          "questions": [
            {
              "id": 999,
              "level": 2,
              "is_open_ended": true,
              "is_dynamic_pushback": true,
              "text": "Generating dynamic pushback...",
              "humor_note": "Answer in exactly one sentence.",
              "choices": []
            }
          ]
        }
      ]
    },
    "traction": {
      "levels": [
        {
          "level": 1,
          "label": "The Scale",
          "emoji": "📈",
          "tagline": "Managing the chaos of early growth.",
          "description": "You have real users and revenue. The machine is working, but parts are breaking. How do you lead?",
          "questions": [
            {
              "id": 301,
              "level": 1,
              "text": "Your server crashes during your biggest PR day. Your team is panicking. What do you do?",
              "choices": [
                { "id": "a", "label": "Jump into the codebase myself to help the lead engineer fix it.", "weight": 4, "archetype_signal": "builder" },
                { "id": "b", "label": "Draft a brilliant, humorous tweet turning the downtime into a marketing win.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "c", "label": "Shield the engineering team from all external noise so they can focus on the fix.", "weight": 4, "archetype_signal": "operator" },
                { "id": "d", "label": "Personally email the top 50 Enterprise clients apologizing and offering a discount.", "weight": 4, "archetype_signal": "hustler" }
              ]
            },
            {
              "id": 302,
              "level": 1,
              "text": "You are hiring your first executive (VP of Sales). What is the deciding factor?",
              "choices": [
                { "id": "a", "label": "They have a Rolodex of our exact target buyers and can close deals tomorrow.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "They deeply understand the problem and can speak our customers' language.", "weight": 4, "archetype_signal": "missionary" },
                { "id": "c", "label": "They can build scalable, repeatable sales processes from scratch.", "weight": 4, "archetype_signal": "operator" },
                { "id": "d", "label": "They have scaled a company from $1M to $10M before and know the exact playbook.", "weight": 4, "archetype_signal": "strategist" }
              ]
            },
            {
              "id": 303,
              "level": 1,
              "text": "A massive enterprise client demands a custom feature that distracts from your core roadmap. Do you build it?",
              "choices": [
                { "id": "a", "label": "Yes, but I charge them 3x the normal rate to fund our runway.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "No. It dilutes the product vision. I walk away from the deal.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "c", "label": "Yes, but only if I can build it in a way that benefits all other users.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "d", "label": "I negotiate a compromise: a manual workaround today, automated later.", "weight": 4, "archetype_signal": "operator" }
              ]
            }
          ]
        },
        {
          "level": 2,
          "label": "The Pushback",
          "emoji": "🔥",
          "tagline": "How do you defend your logic?",
          "description": "We've analyzed your instincts. Now, let's see how you hold up under pressure.",
          "questions": [
            {
              "id": 999,
              "level": 2,
              "is_open_ended": true,
              "is_dynamic_pushback": true,
              "text": "Generating dynamic pushback...",
              "humor_note": "Answer in exactly one sentence.",
              "choices": []
            }
          ]
        }
      ]
    },
    "seed": {
      "levels": [
        {
          "level": 1,
          "label": "The Capital Match",
          "emoji": "🚀",
          "tagline": "Choosing your partners for the next 10 years.",
          "description": "You are ready for institutional capital. Your choices here define who controls your destiny.",
          "questions": [
            {
              "id": 401,
              "level": 1,
              "text": "You have 4 term sheets. Assuming valuation is identical, which do you sign?",
              "choices": [
                { "id": "a", "label": "A Tier-1 ruthlessly competitive fund known for firing founders who miss targets.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "A Tier-3 fund with incredibly friendly terms and total hands-off founder control.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "c", "label": "A strategic corporate venture arm that might eventually try to acquire or clone you.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "d", "label": "A massive multi-stage fund where you will be a tiny fish in a huge portfolio.", "weight": 4, "archetype_signal": "operator" }
              ]
            },
            {
              "id": 402,
              "level": 1,
              "text": "During diligence, an investor points out a massive flaw in your unit economics. You:",
              "choices": [
                { "id": "a", "label": "Admit it instantly. Show them how their capital is exactly what fixes the flaw.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "b", "label": "Defend the model. Prove mathematically why the flaw is actually a long-term moat.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "c", "label": "Promise to fix it. Pivot the model within 24 hours to show extreme agility.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "d", "label": "Agree, and present the 3 operational changes you've already started to address it.", "weight": 4, "archetype_signal": "operator" }
              ]
            },
            {
              "id": 403,
              "level": 1,
              "text": "Your lead investor demands a board seat and veto rights on future funding. Do you accept?",
              "choices": [
                { "id": "a", "label": "Yes. If they bring the money and network, I am willing to share control.", "weight": 4, "archetype_signal": "hustler" },
                { "id": "b", "label": "No. I walk away. Total control over the vision is non-negotiable.", "weight": 4, "archetype_signal": "visionary" },
                { "id": "c", "label": "I negotiate: Board observer only, with veto rights fading after Series A.", "weight": 4, "archetype_signal": "strategist" },
                { "id": "d", "label": "I accept, but ensure I have two other board members heavily aligned with me.", "weight": 4, "archetype_signal": "operator" }
              ]
            }
          ]
        },
        {
          "level": 2,
          "label": "The Pushback",
          "emoji": "🔥",
          "tagline": "How do you defend your logic?",
          "description": "We've analyzed your instincts. Now, let's see how you hold up under pressure.",
          "questions": [
            {
              "id": 999,
              "level": 2,
              "is_open_ended": true,
              "is_dynamic_pushback": true,
              "text": "Generating dynamic pushback...",
              "humor_note": "Answer in exactly one sentence.",
              "choices": []
            }
          ]
        }
      ]
    }
  }
}
