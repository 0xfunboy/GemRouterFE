# Client HTTP and WebSocket APIs

Give each integration its own GemRouter app key. An operator creates the app, selects its models and allowed browser origins, and supplies the key. Keep it on the application server and send it as `Authorization: Bearer <app-key>`. Dashboard credentials and provider keys serve separate roles. For a browser application, have your backend hold the key and call GemRouter on behalf of the signed-in user.

## Make a text request

Set `GEMROUTER_URL` to the deployment origin without a trailing slash, and load `GEMROUTER_APP_KEY` from your secret store. Use HTTPS for remote deployments. The following commands use the OpenAI surface.

```bash
export GEMROUTER_URL=http://127.0.0.1:4024

curl -fsS "$GEMROUTER_URL/v1/models" \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY"

curl -fsS "$GEMROUTER_URL/v1/chat/completions" \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Reply with OK."}],"max_completion_tokens":64}'
```

The model list contains `data[].id` values visible to this app. Read a successful chat reply from `choices[0].message.content`. Supply `model` when a particular starting model matters. The built-in text order starts with `gemini-4-helium`, `gemini-4-hydrogen` and `gemini-3.8-flash`. The router can serve an authorized fallback when the requested text model is unavailable or outside the app's policy. An explicit Codex request requires the app's Codex permission and the requested model grant. Use `POST /v1beta/decisions` for `gemini-decision-2` and `gemini-decision-1`. [Routing policy](routing.md) · [Codex permissions](codex-account.md)

For an OpenAI-compatible SDK, set its base URL to `$GEMROUTER_URL/v1` and its API key to the app key. With the unversioned GemRouter or DeepSeek surface, use the origin as the base URL. Operators choose which surfaces to enable. Fetch `GET /health` and inspect `compatibility.enabledSurfaces` for this deployment.

## Route reference

The paths below are relative to the origin. [Vision, Live and Decisions](desktop.md) explains the separate grants, native Gemini URL layout and WebSocket setup. Client routes require an app key. A request with a browser `Origin` header must match the app's origin policy.

| Method and path | Input | Successful result |
| --- | --- | --- |
| `GET /v1/models`, `GET /models` | App key | App-filtered model list. A Decision entry includes its native endpoint. |
| `POST /v1/chat/completions`, `POST /chat/completions` | Nonempty `messages` array, optional `model` | Chat completion or server-sent events (SSE). |
| `POST /v1/responses` | `input` text or messages, optional `instructions`, `model`, `max_output_tokens` | Assistant text in `output[0].content[0].text` or Responses SSE events. |
| `GET /v1beta/models` | App key | Native Gemini model catalog for the app. |
| `POST /v1beta/models/{model}:generateContent` | Gemini `contents` with text or inline media | Native Gemini response with `candidates`. |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Same Gemini payload | Native SSE frames. |
| WebSocket `/live` or `/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent` | Authenticated upgrade, then Gemini `setup` with a granted Live model | Bidirectional session after `setupComplete`. |
| `POST /v1beta/decisions` | `model`, `input`, `questions` | Typed `answers` keyed by question ID and native Google `usage` when supplied. |
| `POST /v1/images/generations`, `POST /images/generations` | Authorized image model, `prompt`, optional `size`, `n: 1`, `response_format` | Gemini returns `data[0].b64_json` by default or a data URL for `url`. Agnes returns a provider URL. |
| `POST /v1/embeddings`, `POST /embeddings` | Authorized Gemini embedding `model`, `input` as one string or an array of strings, optional integer `dimensions`; configured local Ollama embeddings are also supported when enabled | `data[].embedding` vectors with indices, model and estimated input usage. |
| `POST /tts`, `POST /v1/audio/speech` | Text in `input`, optional `model`, `voice`, `response_format`, and `speed` | Binary audio. `x-gemrouter-backend-model` and `x-gemrouter-voice` report the model and voice used. |
| `GET /tts/voices` | App key, optional `gender=female` or `gender=male` | Model IDs authorized for this app, voice names, and output formats. |
| `POST /v1/vision`, `POST /vision` | Chat messages containing text and inline image data | A synchronous chat completion from an authorized Gemini Vision model or the configured local Ollama vision model. |
| `POST /v1/videos`, `POST /videos` | Authorized Agnes video `model`, `prompt` and optional `size` | Waits for the provider job and returns `data[0].url`, `size` and `seconds`. |
| `GET /api/version`, `GET /api/tags`, `POST /api/show` | Ollama surface. For show, supply `model` or `name`. | Compatibility version, models visible to the app, or model information. |
| `POST /api/chat`, `POST /api/generate` | Ollama `messages` or `prompt`, optional `model`, `format`, `options`, `stream` | Newline-delimited JSON by default. Set `stream: false` for one JSON response. |

GemRouter and DeepSeek share the unversioned model, chat and image routes. Either surface enables those paths. The OpenAI switch controls its model, chat, image and Responses routes. Decisions, embeddings, vision and Agnes video have their own provider availability checks. Ask the operator for the exact local models and enabled Agnes IDs when using these dedicated routes. The image route forwards `size` to Agnes. Gemini image requests currently use the provider's default dimensions. [Configuration](configuration.md)

## Text to speech

Grant speech model IDs in the app editor. The IDs and their speech endpoint also appear in `GET /v1/models` for that app. Use `tts-1` for automatic selection or send a Gemini TTS model ID to try it first.

```bash
curl -fsS "$GEMROUTER_URL/v1/audio/speech" \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"tts-1","input":"Ciao, questa è una prova.","voice":"im_nicola","response_format":"opus","speed":1}' \
  -o speech.ogg
```

WAV is the default at `/tts` and MP3 is the default at `/v1/audio/speech`. `opus` returns Ogg/Opus for Telegram. `pcm` returns raw 24 kHz mono signed 16-bit little-endian samples. The gateway also accepts `female` and `male` as voice aliases. For GoonersBot use the router origin as `TTS_BASE_URL` (the bot adds `/v1/audio/speech`), its app key as `TTS_API_KEY`, and `tts-1` as `TTS_MODEL`. The client voice names `im_nicola`, `am_michael`, and `em_alex` map to Gemini voices.

The speech queue shares one request deadline with inference and audio encoding. A full queue returns HTTP 429 with `Retry-After`. The tracker records the served model and usage. [Speech configuration](configuration.md#gemini-speech) · [Google speech generation](https://aistudio.google.com/docs/speech-generation)

## Gemini embeddings without Ollama

The built-in Gemini embedding models are `gemini-embedding-2` and `gemini-embedding-001`. In the dashboard app editor, select each required model under the custom model policy and save, or use the all-model policy. Both appear with an `embeddings` capability; they are selectable as permissions and excluded from the chat tester. Confirm access with `GET /v1/models` using the client's existing app key. `403 model_not_allowed` means the app lacks that model grant; a disabled or unsupported embedding model returns `404 embedding_model_not_available`.

```bash
curl -fsS "$GEMROUTER_URL/v1/embeddings" \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"gemini-embedding-2","input":"A document to index","dimensions":3072}'
```

Each input produces an indexed vector in `data[]`. `dimensions` is forwarded to Google's `outputDimensionality`. Gemini requests use per-model account admission and quota accounting, and can retry another eligible key for the same model. They never require a running Ollama service or silently switch embedding models. Quota and retry controls apply independently of chat routing.

Keep the embedding model and dimensions alongside every stored vector and query the matching index. The vector spaces of `gemini-embedding-2` and `gemini-embedding-001` are incompatible, including at the same 3072 dimensions. Switching from `bge-m3`, or between the two Gemini models, requires re-embedding the relevant index. A client-side fallback between Gemini embedding models needs separate model-specific indexes and matching query vectors; dimension checks alone are insufficient. See [Google's migration guidance](https://aistudio.google.com/docs/embeddings#migration).

## Messages, streaming and usage

Chat accepts the roles `system`, `developer`, `user` and `assistant`. The router maps `developer` to `system`. Send the conversation history the model should use on each request. The supported text contract is one completion per request. Nonempty tool lists are rejected. For structured text, provide `response_format` on chat or `text.format` on Responses and validate the returned JSON against your schema. Use `/v1/vision` for image interpretation through Gemini or local Ollama. It accepts an `image_url` content part with a base64 data URL alongside the user's text.

For chat SSE, set `stream: true`, read `choices[].delta.content`, and consume the stream through its terminal event. Set `stream_options.include_usage: true` to request a usage chunk when available. Responses streams emit events such as `response.output_text.delta` and `response.completed`. Ollama streams use one JSON object per line and a final `done: true` record. The Gemini and Codex clients buffer the provider result before delivering generated text. Applications consuming streams should handle errors after the initial HTTP 200.

On nonstreaming text responses, inspect `x-gemrouter-backend`, `x-gemrouter-backend-model` and, when supplied, `x-gemrouter-fallback-reason` to identify which backend actually answered. Streaming headers can carry only the information available when the stream opens. Keep the `x-request-id` for correlation with the operator.

Chat and Responses usage for Gemini, NVIDIA and Ollama is estimated from text length. Codex uses measured upstream tokens when available. Decision responses use Google's input and output counters. Operators can inspect recent text interaction prompts and replies in the dashboard. Treat submitted content accordingly. [Guest and operator telemetry](operations.md)

## Classify input with Gemini Decisions

Grant `gemini-decision-2` or `gemini-decision-1` in the app’s **Decision** section. Set `model` to a granted ID. Send between one and 1,000 named questions over the same input. The question types are `noul` for a yes/no decision, `choice` for a single selection and `score` for a rubric. Supply text or inline media. GemRouter rejects provider file URIs because provider accounts are shared across applications. [Google Decisions request and response formats](https://aistudio.google.com/docs/decisions-api)

```bash
curl -fsS "$GEMROUTER_URL/v1beta/decisions" \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model":"gemini-decision-2",
    "input":"My mug arrived cracked.",
    "questions":{"damaged":{"type":"noul","instructions":"Did the item arrive damaged?"}}
  }'
```

Read the probability from `answers.damaged.noul` and the confidence from `answers.damaged.confidence`. Decision usage can have positive `total_input_tokens` with zero `total_output_tokens`.

## Diagnostics and errors

| Route | Access | Meaning |
| --- | --- | --- |
| `GET /health` | Public | Runtime snapshot and enabled compatibility surfaces. HTTP success confirms the router answered. A successful inference verifies a specific model. |
| `GET /dashboard/summary` | Public | Guest overview with aggregate activity and usage. |
| `GET /v1/provider/models` | App key | App-filtered entries from the provider catalog with capability and availability fields. |
| `GET /v1/provider/runtime`, `GET /v1/provider/quota` | App key | Runtime routing data and shared pool quota observations. Local remaining quota is an estimate for each project group and model. |
| `GET /v1/provider/nvidia/scoreboard` | App key | NVIDIA model telemetry when configured. |

Most router-generated HTTP errors contain `error.code`, `error.message` and `error.type`. Framework-level errors and stream events can use a different envelope.

| Status | Common cause | Client action |
| --- | --- | --- |
| 400 | Invalid input or incompatible endpoint | Check the model, content shape and supported features. |
| 401 / 403 | Missing, invalid or revoked app key, disallowed origin or missing model access | Check the key and app policy with the operator. |
| 404 | Disabled surface or unavailable model | Check enabled surfaces and the model ID. |
| 429 | App rate or concurrency limit, or exhausted provider quota | Inspect the error code. Reduce concurrency or retry with bounded backoff when capacity can return. |
| 502 / 503 / 504 | Upstream failure, unavailable backend or deadline | Record the request ID. A timeout can arrive after upstream dispatch, so a retry can consume additional quota or create another media job. |
