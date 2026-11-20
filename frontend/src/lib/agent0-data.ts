// Pre-calibrated Founder DNA Question Bank
export const AGENT0_LEVELS_BY_STAGE: Record<string, any[]> = {
  "idea": [
    {
      "level": 1,
      "label": "Core Alignment",
      "emoji": "\ud83d\udca1",
      "tagline": "The Origin Story",
      "description": "Where the mission became personal.",
      "questions": [
        {
          "id": 101,
          "level": 1,
          "text": "In one sentence \u2014 not a pitch, not a description \u2014 what made you decide this specific problem was worth your time?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    },
    {
      "level": 2,
      "label": "Deep Scenarios",
      "emoji": "\ud83e\udde0",
      "tagline": "Calibrating the Engine",
      "description": "Deep tactical scenarios that reveal your psychological operating systems under stress.",
      "questions": [
        {
          "id": 111,
          "level": 1,
          "text": "What specific shift â€” in behaviour, technology, or regulation â€” makes this the right moment for this idea?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "A regulatory change is opening access to a previously locked market segment.",
              "weight": 3,
              "archetype_signal": "strategist"
            },
            {
              "id": "b",
              "label": "A new enabling technology has matured enough to make the solution viable at scale.",
              "weight": 4,
              "archetype_signal": "visionary"
            },
            {
              "id": "c",
              "label": "Customer frustration with existing solutions has reached a breaking point â€” the pain is now loud.",
              "weight": 4,
              "archetype_signal": "missionary"
            }
          ]
        },
        {
          "id": 112,
          "level": 1,
          "text": "Who is doing the closest thing to this already, and why is their approach insufficient?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Large incumbents â€” they prioritize enterprise accounts and ignore underserved segments entirely.",
              "weight": 3,
              "archetype_signal": "contrarian"
            },
            {
              "id": "b",
              "label": "Global players â€” they fail to understand the nuanced context and trust dynamics of my target users.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "Informal solutions â€” they are fragmented, manual, and cannot scale beyond a local footprint.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 113,
          "level": 1,
          "text": "Describe your ideal first customer in one sentence. Not a demographic â€” a specific person in a specific situation.",
          "is_open_ended": true
        },
        {
          "id": 114,
          "level": 2,
          "text": "What would need to be true about the market for this to be a $10M business in 5 years?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "We capture a meaningful share of a large but fragmented market through superior unit economics.",
              "weight": 3,
              "archetype_signal": "strategist"
            },
            {
              "id": "b",
              "label": "Our customer acquisition stays highly organic through referrals and word-of-mouth retention.",
              "weight": 4,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "We expand from a narrow core use case into an adjacent product suite with strong cross-sell.",
              "weight": 4,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 115,
          "level": 2,
          "text": "You have been working on this for 6 months and have zero users. What do you do next week?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Tear down the prototype and spend a week sitting with 20 real prospective users to find the gap.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "b",
              "label": "Run a targeted campaign with a strong incentive to force early trials and generate real signal.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Shift the value proposition to a buyer who can mandate adoption across a group at once.",
              "weight": 4,
              "archetype_signal": "strategist"
            }
          ]
        },
        {
          "id": 116,
          "level": 2,
          "text": "What is the version of this business that fails? Walk me through the mechanics.",
          "is_open_ended": true
        },
        {
          "id": 117,
          "level": 2,
          "text": "Why are you better positioned to build this than anyone else right now?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "I have deep domain experience navigating the specific ecosystem, regulations, and relationships this requires.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "b",
              "label": "I have technical expertise that lets me build this at a fraction of the cost of any competitor.",
              "weight": 3,
              "archetype_signal": "builder"
            },
            {
              "id": "c",
              "label": "My lived experience with this problem makes it impossible for me to quit until it is solved.",
              "weight": 4,
              "archetype_signal": "missionary"
            }
          ]
        }
      ]
    },
    {
      "level": 3,
      "label": "The Stress Test",
      "emoji": "\ud83d\udd25",
      "tagline": "Conviction Stress-Test",
      "description": "Brutal friction targeting your core assumption gaps and relationship with failure.",
      "questions": [
        {
          "id": 801,
          "level": 3,
          "text": "What is the strongest argument against this business? Not the obvious one \u2014 the one that actually keeps you up at night.",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 802,
          "level": 3,
          "text": "What have you already been wrong about in building this? What did you change because of it?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 803,
          "level": 3,
          "text": "If this fails \u2014 and you have to explain why to someone who believed in you \u2014 what do you think you will say?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 804,
          "level": 3,
          "text": "When a user tells you they love your product, but active session logs show they haven't logged in for 3 weeks and went back to manual spreadsheets, you believe:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They are basically sold; they just have short-term distractions that we'll solve with push notifications.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "The product failed to deliver immediate utility. Polite feedback is a polite lie, and we have zero retention.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "c",
              "label": "We need a re-engagement campaign to remind them of the value and get them back into the habit.",
              "weight": 2,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our core workflow is too complex â€” the switching cost from their current process is too high.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 805,
          "level": 3,
          "text": "A sophisticated investor tells you that a global, well-funded competitor could launch your exact features as a minor update next month. You respond:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They won't. They are too corporate and slow, and our local passion is our unbeatable moat.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "Our embedded user trust and community networks cannot be replicated by a feature drop from an outsider.",
              "weight": 3,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "Acknowledge the risk. We would pivot to a deep integration that makes us a distribution node, not an app.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our technology stack has proprietary features that would take them 12 months to reverse-engineer.",
              "weight": 2,
              "archetype_signal": "builder"
            }
          ]
        }
      ]
    },
    {
      "level": 4,
      "label": "Linguistic Fingerprint",
      "emoji": "\ud83c\udf99\ufe0f",
      "tagline": "Your Voice, Un-filtered",
      "description": "The raw truth about the problem in your own unfiltered words.",
      "questions": [
        {
          "id": 850,
          "level": 4,
          "text": "Describe the last time this problem \u2014 not your solution, the underlying problem \u2014 stopped you from sleeping. What was happening? What were you thinking about?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    }
  ],
  "mvp": [
    {
      "level": 1,
      "label": "Core Alignment",
      "emoji": "\ud83d\udee0\ufe0f",
      "tagline": "The Origin Story",
      "description": "Where the mission became personal.",
      "questions": [
        {
          "id": 201,
          "level": 1,
          "text": "Your MVP is live. What is the most important thing you have learned from it that you did not expect?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    },
    {
      "level": 2,
      "label": "Deep Scenarios",
      "emoji": "\ud83e\udde0",
      "tagline": "Calibrating the Engine",
      "description": "Deep tactical scenarios that reveal your psychological operating systems under stress.",
      "questions": [
        {
          "id": 211,
          "level": 1,
          "text": "Your MVP is live. 50 signups. After 2 weeks, 35 have never returned. Your immediate move?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Study the 15 who came back first \u2014 they're already telling me something the others won't.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "b",
              "label": "Call the 35 who left \u2014 I need to hear the rejection directly, not infer it from data.",
              "weight": 3,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "Look at the drop-off in the funnel \u2014 which exact step loses them and why.",
              "weight": 3,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 212,
          "level": 1,
          "text": "What is the single feature in your MVP that users spend the most time on?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "The core tracking/dashboard view â€” users want visibility before they want anything else.",
              "weight": 4,
              "archetype_signal": "builder"
            },
            {
              "id": "b",
              "label": "The notification or collaboration layer â€” the social proof and sharing mechanics.",
              "weight": 4,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "The transaction or workflow completion screen â€” they care about getting to done faster.",
              "weight": 3,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 213,
          "level": 1,
          "text": "Describe your single best current customer. What do they use your product for, and why does it matter to them personally?",
          "is_open_ended": true
        },
        {
          "id": 901,
          "level": 2,
          "text": "A major platform company approaches you with a partnership offer to white-label your product under their brand for 30M+ users â€” but requires 24 months of exclusivity and 40% revenue share. Your runway is 8 months. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Take it immediately â€” their distribution buys 10 years of growth and guarantees survival.",
              "weight": 2,
              "archetype_signal": "hustler"
            },
            {
              "id": "b",
              "label": "Decline the exclusivity â€” giving up customer data ownership and long-term independence is too dangerous.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "Negotiate a phased exclusivity based on real acquisition milestones rather than a blanket lockout.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Propose a time-limited pilot first without full corporate lock-in to prove actual unit economics.",
              "weight": 3,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 902,
          "level": 2,
          "text": "A large government procurement tender lands on your desk worth 4x your current annual revenue — but requires 9 months of cycles, a physical local office, and a 90-day payment lag. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Decline the distraction \u2014 long government procurement cycles are slow and destroys startup momentum.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Pursue it full throttle \u2014 winning government backing establishes unbeatable regulatory moat.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Partner with a local clearing distributor to handle procurement friction while we focus purely on execution.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Pitch them a small sandbox trial with one department before committing resource reallocation.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 903,
          "level": 2,
          "text": "A well-funded Lagos-based competitor raises $5M and announces expansion into Kenya. You have been in Nairobi for 18 months. What do you do in the next 30 days?",
          "is_open_ended": true
        },
        {
          "id": 904,
          "level": 2,
          "text": "Your lead engineer got a visa to relocate abroad and has a $180,000 global remote offer. They leave in 4 weeks. Your next fundraising round depends on a launch milestone in 6 weeks. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Contract them part-time for high hourly rates to guarantee the launch, and start local recruitment immediately.",
              "weight": 3,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Promote a junior developer today, split the work, and pivot the product release scope to hit the deadline.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Offer them immediate equity top-up and a co-founder title to match their conviction with the company's growth.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "d",
              "label": "Accept their exit gracefully, freeze new features, and present the transition transparently to active investors.",
              "weight": 4,
              "archetype_signal": "strategist"
            }
          ]
        }
      ]
    },
    {
      "level": 3,
      "label": "The Stress Test",
      "emoji": "\ud83d\udd25",
      "tagline": "Conviction Stress-Test",
      "description": "Brutal friction targeting your core assumption gaps and relationship with failure.",
      "questions": [
        {
          "id": 801,
          "level": 3,
          "text": "What is the strongest argument against this business? Not the obvious one \u2014 the one that actually keeps you up at night.",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 802,
          "level": 3,
          "text": "What have you already been wrong about in building this? What did you change because of it?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 803,
          "level": 3,
          "text": "If this fails \u2014 and you have to explain why to someone who believed in you \u2014 what do you think you will say?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 804,
          "level": 3,
          "text": "When a user tells you they love your product, but active session logs show they haven't logged in for 3 weeks and went back to manual spreadsheets, you believe:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They are basically sold; they just have short-term distractions that we'll solve with push notifications.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "The product failed to deliver immediate utility. Polite feedback is a polite lie, and we have zero retention.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "c",
              "label": "We need to run a re-engagement campaign to remind them of the value and get them back into the habit.",
              "weight": 2,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our payment or cash-out API fee is too high, making manual spreadsheets cheaper.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 805,
          "level": 3,
          "text": "A sophisticated investor tells you that a global, well-funded competitor could launch your exact features as a minor update next month. You respond:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They won't. They are too corporate and slow, and our local passion is our unbeatable moat.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "Our embedded user trust and community networks cannot be replicated by a feature drop from an outsider.",
              "weight": 3,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "Acknowledge the risk. We would pivot to a deep integration that makes us a distribution node, not an app.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our technology stack has proprietary features that would take them 12 months to reverse-engineer.",
              "weight": 2,
              "archetype_signal": "builder"
            }
          ]
        }
      ]
    },
    {
      "level": 4,
      "label": "Linguistic Fingerprint",
      "emoji": "\ud83c\udf99\ufe0f",
      "tagline": "Your Voice, Un-filtered",
      "description": "The raw truth about the problem in your own unfiltered words.",
      "questions": [
        {
          "id": 850,
          "level": 4,
          "text": "Describe the last time this problem \u2014 not your solution, the underlying problem \u2014 stopped you from sleeping. What was happening? What were you thinking about?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    }
  ],
  "traction": [
    {
      "level": 1,
      "label": "Core Alignment",
      "emoji": "\ud83d\udcc8",
      "tagline": "The Origin Story",
      "description": "Where the mission became personal.",
      "questions": [
        {
          "id": 301,
          "level": 1,
          "text": "You have early traction. What is the number you look at first thing every morning, and what does it tell you?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    },
    {
      "level": 2,
      "label": "Deep Scenarios",
      "emoji": "\ud83e\udde0",
      "tagline": "Calibrating the Engine",
      "description": "Deep tactical scenarios that reveal your psychological operating systems under stress.",
      "questions": [
        {
          "id": 311,
          "level": 1,
          "text": "You have organic customer acquisition loops, but scale requires structured capital. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Document the loop metrics in a playbook, and hire a local agency to scale it.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Double down on community-led growth \u2014 institutional capital will distort the engine.",
              "weight": 4,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "Raise a targeted pre-Series A round from active East African VCs.",
              "weight": 3,
              "archetype_signal": "strategist"
            }
          ]
        },
        {
          "id": 312,
          "level": 1,
          "text": "Which traction metric is the most reliable indicator of your product-market fit?",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Month-on-Month transactional value growth (GTV).",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "b",
              "label": "D30 merchant retention \u2014 whether they run their business on us every single day.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "c",
              "label": "Net Promoter Score and organic peer-to-peer referral rate.",
              "weight": 4,
              "archetype_signal": "community_catalyst"
            }
          ]
        },
        {
          "id": 313,
          "level": 1,
          "text": "Describe your hiring philosophy for scaling. How do you find and vet talent in Nairobi that fits your culture?",
          "is_open_ended": true
        },
        {
          "id": 901,
          "level": 2,
          "text": "Safaricom Business approaches you with a partnership offer to white-label your product under the M-Pesa brand for 30M+ subscribers \u2014 but requires 24 months of exclusivity and 40% revenue share. Your runway is 8 months. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Take it immediately \u2014 Safaricom distribution buys 10 years of growth and guarantees survival.",
              "weight": 2,
              "archetype_signal": "hustler"
            },
            {
              "id": "b",
              "label": "Decline the exclusivity \u2014 giving up customer data ownership and long-term independence is too dangerous.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "Negotiate a phased exclusivity based on real subscriber acquisition milestones in Safari Valley.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Propose a pilot in Nairobi/Kisumu first without full corporate lock-in to prove actual unit economics.",
              "weight": 3,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 902,
          "level": 2,
          "text": "A large government procurement tender lands on your desk worth 4x your current annual revenue — but requires 9 months of cycles, a physical local office, and a 90-day payment lag. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Decline the distraction \u2014 long government procurement cycles are slow and destroys startup momentum.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Pursue it full throttle \u2014 winning government backing establishes unbeatable regulatory moat.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Partner with a local clearing distributor to handle procurement friction while we focus purely on execution.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Pitch them a small sandbox trial with one department before committing resource reallocation.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 903,
          "level": 2,
          "text": "A well-funded Lagos-based competitor raises $5M and announces expansion into Kenya. You have been in Nairobi for 18 months. What do you do in the next 30 days?",
          "is_open_ended": true
        },
        {
          "id": 904,
          "level": 2,
          "text": "Your lead engineer got a visa to relocate abroad and has a $180,000 global remote offer. They leave in 4 weeks. Your next fundraising round depends on a launch milestone in 6 weeks. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Contract them part-time for high hourly rates to guarantee the launch, and start local recruitment immediately.",
              "weight": 3,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Promote a junior developer today, split the work, and pivot the product release scope to hit the deadline.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Offer them immediate equity top-up and a co-founder title to match their conviction with the company's growth.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "d",
              "label": "Accept their exit gracefully, freeze new features, and present the transition transparently to active investors.",
              "weight": 4,
              "archetype_signal": "strategist"
            }
          ]
        }
      ]
    },
    {
      "level": 3,
      "label": "The Stress Test",
      "emoji": "\ud83d\udd25",
      "tagline": "Conviction Stress-Test",
      "description": "Brutal friction targeting your core assumption gaps and relationship with failure.",
      "questions": [
        {
          "id": 801,
          "level": 3,
          "text": "What is the strongest argument against this business? Not the obvious one \u2014 the one that actually keeps you up at night.",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 802,
          "level": 3,
          "text": "What have you already been wrong about in building this? What did you change because of it?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 803,
          "level": 3,
          "text": "If this fails \u2014 and you have to explain why to someone who believed in you \u2014 what do you think you will say?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 804,
          "level": 3,
          "text": "When a user tells you they love your product, but active session logs show they haven't logged in for 3 weeks and went back to manual spreadsheets, you believe:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They are basically sold; they just have short-term distractions that we'll solve with push notifications.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "The product failed to deliver immediate utility. Polite feedback is a polite lie, and we have zero retention.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "c",
              "label": "We need to run a re-engagement campaign to remind them of the value and get them back into the habit.",
              "weight": 2,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our payment or cash-out API fee is too high, making manual spreadsheets cheaper.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 805,
          "level": 3,
          "text": "A sophisticated investor tells you that a global, well-funded competitor could launch your exact features as a minor update next month. You respond:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They won't. They are too corporate and slow, and our local passion is our unbeatable moat.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "Our embedded user trust and community networks cannot be replicated by a feature drop from an outsider.",
              "weight": 3,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "Acknowledge the risk. We would pivot to a deep integration that makes us a distribution node, not an app.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our technology stack has proprietary features that would take them 12 months to reverse-engineer.",
              "weight": 2,
              "archetype_signal": "builder"
            }
          ]
        }
      ]
    },
    {
      "level": 4,
      "label": "Linguistic Fingerprint",
      "emoji": "\ud83c\udf99\ufe0f",
      "tagline": "Your Voice, Un-filtered",
      "description": "The raw truth about the problem in your own unfiltered words.",
      "questions": [
        {
          "id": 850,
          "level": 4,
          "text": "Describe the last time this problem \u2014 not your solution, the underlying problem \u2014 stopped you from sleeping. What was happening? What were you thinking about?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    }
  ],
  "seed": [
    {
      "level": 1,
      "label": "Core Alignment",
      "emoji": "\ud83d\ude80",
      "tagline": "The Origin Story",
      "description": "Where the mission became personal.",
      "questions": [
        {
          "id": 401,
          "level": 1,
          "text": "You are raising or have raised. What is the hardest question an investor has asked you, and how did you answer it?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    },
    {
      "level": 2,
      "label": "Deep Scenarios",
      "emoji": "\ud83e\udde0",
      "tagline": "Calibrating the Engine",
      "description": "Deep tactical scenarios that reveal your psychological operating systems under stress.",
      "questions": [
        {
          "id": 411,
          "level": 1,
          "text": "In the first 10 minutes of a Tier 1 VC pitch meeting, you are primarily establishing:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "That the market timing is a structural shift, not a trend.",
              "weight": 3,
              "archetype_signal": "visionary"
            },
            {
              "id": "b",
              "label": "That I understand this customer more deeply than anyone else in the room.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "That our unit economics are proven and we can scale predictably.",
              "weight": 4,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 412,
          "level": 1,
          "text": "An investor says: 'The market is real, but I'm not sure you are the right team.' You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Agree to disagree, and pivot immediately to our retention numbers.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "b",
              "label": "Ask directly: 'What would the right team look like to you?' and use their answer to reframe.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "c",
              "label": "Explain why the unique merchant insights we have could only be built by our team.",
              "weight": 4,
              "archetype_signal": "missionary"
            }
          ]
        },
        {
          "id": 413,
          "level": 1,
          "text": "Detail your hiring philosophy. How do you construct your leadership team (CFO, COO, VP of Eng) to survive scaling?",
          "is_open_ended": true
        },
        {
          "id": 901,
          "level": 2,
          "text": "Safaricom Business approaches you with a partnership offer to white-label your product under the M-Pesa brand for 30M+ subscribers \u2014 but requires 24 months of exclusivity and 40% revenue share. Your runway is 8 months. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Take it immediately \u2014 Safaricom distribution buys 10 years of growth and guarantees survival.",
              "weight": 2,
              "archetype_signal": "hustler"
            },
            {
              "id": "b",
              "label": "Decline the exclusivity \u2014 giving up customer data ownership and long-term independence is too dangerous.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "c",
              "label": "Negotiate a phased exclusivity based on real subscriber acquisition milestones in Safari Valley.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Propose a pilot in Nairobi/Kisumu first without full corporate lock-in to prove actual unit economics.",
              "weight": 3,
              "archetype_signal": "operator"
            }
          ]
        },
        {
          "id": 902,
          "level": 2,
          "text": "A large government procurement tender lands on your desk worth 4x your current annual revenue — but requires 9 months of cycles, a physical local office, and a 90-day payment lag. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Decline the distraction \u2014 long government procurement cycles are slow and destroys startup momentum.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Pursue it full throttle \u2014 winning government backing establishes unbeatable regulatory moat.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Partner with a local clearing distributor to handle procurement friction while we focus purely on execution.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Pitch them a small sandbox trial with one department before committing resource reallocation.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 903,
          "level": 2,
          "text": "A well-funded Lagos-based competitor raises $5M and announces expansion into Kenya. You have been in Nairobi for 18 months. What do you do in the next 30 days?",
          "is_open_ended": true
        },
        {
          "id": 904,
          "level": 2,
          "text": "Your lead engineer got a visa to relocate abroad and has a $180,000 global remote offer. They leave in 4 weeks. Your next fundraising round depends on a launch milestone in 6 weeks. You:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "Contract them part-time for high hourly rates to guarantee the launch, and start local recruitment immediately.",
              "weight": 3,
              "archetype_signal": "operator"
            },
            {
              "id": "b",
              "label": "Promote a junior developer today, split the work, and pivot the product release scope to hit the deadline.",
              "weight": 3,
              "archetype_signal": "hustler"
            },
            {
              "id": "c",
              "label": "Offer them immediate equity top-up and a co-founder title to match their conviction with the company's growth.",
              "weight": 4,
              "archetype_signal": "missionary"
            },
            {
              "id": "d",
              "label": "Accept their exit gracefully, freeze new features, and present the transition transparently to active investors.",
              "weight": 4,
              "archetype_signal": "strategist"
            }
          ]
        }
      ]
    },
    {
      "level": 3,
      "label": "The Stress Test",
      "emoji": "\ud83d\udd25",
      "tagline": "Conviction Stress-Test",
      "description": "Brutal friction targeting your core assumption gaps and relationship with failure.",
      "questions": [
        {
          "id": 801,
          "level": 3,
          "text": "What is the strongest argument against this business? Not the obvious one \u2014 the one that actually keeps you up at night.",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 802,
          "level": 3,
          "text": "What have you already been wrong about in building this? What did you change because of it?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 803,
          "level": 3,
          "text": "If this fails \u2014 and you have to explain why to someone who believed in you \u2014 what do you think you will say?",
          "is_open_ended": true,
          "choices": []
        },
        {
          "id": 804,
          "level": 3,
          "text": "When a user tells you they love your product, but active session logs show they haven't logged in for 3 weeks and went back to manual spreadsheets, you believe:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They are basically sold; they just have short-term distractions that we'll solve with push notifications.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "The product failed to deliver immediate utility. Polite feedback is a polite lie, and we have zero retention.",
              "weight": 4,
              "archetype_signal": "operator"
            },
            {
              "id": "c",
              "label": "We need to run a re-engagement campaign to remind them of the value and get them back into the habit.",
              "weight": 2,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our payment or cash-out API fee is too high, making manual spreadsheets cheaper.",
              "weight": 3,
              "archetype_signal": "builder"
            }
          ]
        },
        {
          "id": 805,
          "level": 3,
          "text": "A sophisticated investor tells you that a global, well-funded competitor could launch your exact features as a minor update next month. You respond:",
          "is_open_ended": false,
          "choices": [
            {
              "id": "a",
              "label": "They won't. They are too corporate and slow, and our local passion is our unbeatable moat.",
              "weight": 1,
              "archetype_signal": "delusion"
            },
            {
              "id": "b",
              "label": "Our embedded user trust and community networks cannot be replicated by a feature drop from an outsider.",
              "weight": 3,
              "archetype_signal": "community_catalyst"
            },
            {
              "id": "c",
              "label": "Acknowledge the risk. We would pivot to a deep integration that makes us a distribution node, not an app.",
              "weight": 4,
              "archetype_signal": "strategist"
            },
            {
              "id": "d",
              "label": "Our technology stack has proprietary features that would take them 12 months to reverse-engineer.",
              "weight": 2,
              "archetype_signal": "builder"
            }
          ]
        }
      ]
    },
    {
      "level": 4,
      "label": "Linguistic Fingerprint",
      "emoji": "\ud83c\udf99\ufe0f",
      "tagline": "Your Voice, Un-filtered",
      "description": "The raw truth about the problem in your own unfiltered words.",
      "questions": [
        {
          "id": 850,
          "level": 4,
          "text": "Describe the last time this problem \u2014 not your solution, the underlying problem \u2014 stopped you from sleeping. What was happening? What were you thinking about?",
          "is_open_ended": true,
          "choices": []
        }
      ]
    }
  ]
};

