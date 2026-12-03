# Optional AI

Manual receipts, photo attachments, shopping, item splits and settlements work with no API key. The app shows photo scanning and automatic category preferences when their respective model is configured.

**OpenAI** is the default. Set `OPENAI_API_KEY` in the Compose project's `.env` and run `docker compose up -d`. For the Docker demo, use the same file and run `docker compose -f compose.demo.yaml up -d`. For the Node development demo, use `.env.local` and restart the dev server. OpenAI uses Decisions for shopping emojis, receipt item emojis, and split categories, and Responses for photo scans.

To choose your OpenAI models, set `OPENAI_DECISIONS_MODEL` for emojis and categories and `OPENAI_RECEIPT_MODEL` for receipt photos. Both default to `gpt-6-luna`. Choose models supported by the respective API.

**Other providers** can use a Chat Completions endpoint with bearer authentication. Set the following server variables in the same file. Splittrip sends requests only to the selected provider. A text model enables categories and emojis. A vision model enables receipt scans. Either model setting can be left empty.

| Setting | Value |
| --- | --- |
| `SPLITTRIP_AI_CHAT_URL` | Full endpoint, such as `https://api.anthropic.com/v1/chat/completions` or `https://api.mistral.ai/v1/chat/completions` |
| `SPLITTRIP_AI_API_KEY` | A key from the selected provider |
| `SPLITTRIP_AI_TEXT_MODEL` | A chat model ID available to that key |
| `SPLITTRIP_AI_VISION_MODEL` | A model ID that accepts base64 receipt photos |

Check the provider's [Claude compatibility guide](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk) or [Mistral vision guide](https://docs.mistral.ai/inference/conversations/vision) for supported models.

- **Receipt scans** send the image and possible payer names to the configured provider. The imported receipt is immediately editable. Attaching an image manually stores it on the host.
- **Automatic choices** send item names for emoji suggestions and receipt categories. Creating a trip with the emoji picker untouched sends its name for one emoji suggestion. Picking an emoji or choosing **No emoji** skips that request. A traveler's category preferences can exclude them from the initial split. Every participant and emoji can still be changed manually.
- **Usage** defaults to 20 receipt scan attempts per instance per Vienna calendar day. Set `SPLITTRIP_DAILY_SCAN_LIMIT` to change it. This limit covers photo scans. Emoji and category requests are separate.
