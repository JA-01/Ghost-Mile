/**
 * The Ghost Mile Keeper as a raw ElevenLabs agent config.
 *
 * The returned object is the snake_case REST body for
 * `POST /v1/convai/agents/create` and `PATCH /v1/convai/agents/{agent_id}`.
 * It is pure: no filesystem, environment, network, credentials, or sessions.
 *
 * Prompt text is consumed exactly as supplied (the push script reads
 * `agent/prompt.md` as plain UTF-8).
 */

const KEEPER_NAME = "Ghost Mile Keeper";
const KEEPER_VOICE_ID = "SAz9YHcvj6GT2YYXdXww"; // River
const KEEPER_VOICE_MODEL = "eleven_v4_turbo";
const KEEPER_LLM = "gemini-3.5-flash";

/**
 * Road-scope fallbacks. Every session still sends all eight variables;
 * these values only keep the agent coherent before the first override.
 */
const DYNAMIC_VARIABLE_DEFAULTS: Record<string, string> = {
  scope: "road",
  opening_line:
    "This is the whole road, Seligman to Kingman. Seventeen voices are on it. Where should we start?",
  place_name: "Route 66",
  place_id: "none",
  today: "Monday 30 November 2026",
  just_heard: "none",
  place_archive: "none",
  road_archive: "none",
};

export type KeeperStringProperty = {
  type: "string";
  description: string;
};

export interface KeeperClientTool {
  type: "client";
  name: "play_ghost" | "open_recorder" | "show_place";
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, KeeperStringProperty>;
    required?: string[];
  };
  expects_response: boolean;
  response_timeout_secs?: number;
}

export interface KeeperAgentConfig {
  name: string;
  conversation_config: {
    agent: {
      first_message: string;
      language: string;
      dynamic_variables: {
        dynamic_variable_placeholders: Record<string, string>;
      };
      prompt: {
        prompt: string;
        llm: string;
        temperature: number;
        tools: KeeperClientTool[];
        built_in_tools: {
          end_call: { name: "end_call"; description: string; params: { system_tool_type: "end_call" } };
        };
      };
    };
    tts: {
      voice_id: string;
      model_id: string;
    };
    conversation: {
      text_only: boolean;
    };
  };
  platform_settings: {
    auth: {
      enable_auth: true;
    };
  };
}

export function buildKeeperConfig(
  prompt: string,
  voice: boolean,
): KeeperAgentConfig {
  return {
    name: KEEPER_NAME,
    conversation_config: {
      agent: {
        first_message: "{{opening_line}}",
        language: "en",
        dynamic_variables: {
          dynamic_variable_placeholders: { ...DYNAMIC_VARIABLE_DEFAULTS },
        },
        prompt: {
          prompt,
          llm: KEEPER_LLM,
          temperature: 0.2,
          tools: [
            {
              type: "client",
              name: "play_ghost",
              description:
                "Play one ghost at the current place. Use this instead of retelling a ghost's words when the traveler asks to hear it. Only ghosts open at the current place can be played; sealed, faded, and unknown ids are refused. Returns { ok: true, played, skipped } or { ok: false, reason }.",
              parameters: {
                type: "object",
                properties: {
                  ghost_id: {
                    type: "string",
                    description:
                      "The ghost id from the current place archive, for example g_ps_hometown.",
                  },
                },
                required: ["ghost_id"],
              },
              expects_response: true,
              response_timeout_secs: 90,
            },
            {
              type: "client",
              name: "open_recorder",
              description:
                "End the Keeper session and open the recorder so the traveler can leave a ghost at the current place. Pass reply_to_ghost_id when they are answering an existing ghost.",
              parameters: {
                type: "object",
                properties: {
                  reply_to_ghost_id: {
                    type: "string",
                    description:
                      "The id of the ghost being answered. Omit when leaving a new root ghost.",
                  },
                },
              },
              expects_response: false,
            },
            {
              type: "client",
              name: "show_place",
              description:
                "Move the map to a place and highlight it. Use this in road scope when the traveler asks where a voice is, so they can drive there.",
              parameters: {
                type: "object",
                properties: {
                  place_id: {
                    type: "string",
                    description:
                      "The place id from the road archive, for example peach-springs.",
                  },
                },
                required: ["place_id"],
              },
              expects_response: false,
            },
          ],
          built_in_tools: {
            end_call: { name: "end_call", description: "", params: { system_tool_type: "end_call" } },
          },
        },
      },
      tts: {
        voice_id: KEEPER_VOICE_ID,
        model_id: KEEPER_VOICE_MODEL,
      },
      conversation: {
        // Text mode is the default: the browser starts with textOnly: true
        // and the signed-URL session must not process audio.
        text_only: !voice,
      },
    },
    platform_settings: {
      auth: {
        // Private agent: only signed URLs / conversation tokens can start it.
        enable_auth: true,
      },
    },
  };
}
