# GemRouter

GemRouter is a self-hosted HTTP and WebSocket gateway for Gemini, NVIDIA NIM, Codex and Ollama. Give each application its own key and model permissions, then manage provider accounts, fallback order and local quota estimates from the built-in dashboard.

An OpenAI-compatible client can use `/v1/chat/completions` or `/v1/responses`. The root chat endpoints and the Ollama-compatible routes serve other clients. These interfaces implement a subset of the upstream APIs. For example, use plain text for Gemini chat, use a dedicated endpoint for vision, and expect Gemini and Codex chat streaming to deliver buffered text. [Client API and examples](docs/api.md)

## Run locally

Use Node.js **24.18.0** and pnpm **10.26.1**, the versions specified in `.nvmrc` and `package.json`. From a fresh checkout, install dependencies and create a private configuration file.

```sh
pnpm install --frozen-lockfile
touch .env && chmod 600 .env
```

For a first Gemini text request, set these entries in `.env`. Generate two different random local secrets and replace the Google key placeholder with a credential for your own project. The default data directory is `./data` and the default port is `4024`.

```dotenv
HOST=127.0.0.1
GEMROUTER_ADMIN_TOKEN=<random-operator-secret>
GEMROUTER_BOOTSTRAP_API_KEY=<different-random-client-secret>
GEMROUTER_GEMINI_API_KEYS=<google-project-api-key>
GEMROUTER_GEMINI_API_ACCOUNTS_PATH=data/gemini-api-accounts.json
```

```sh
pnpm build
pnpm start
```

In a second shell, set `GEMROUTER_APP_KEY` to the bootstrap client key or an app key created in the dashboard. The model list shows what that key can discover. Omitting `model` in the text example exercises the default selection. Include `model` when your application needs a particular starting model.

```sh
curl -fsS http://127.0.0.1:4024/health
curl -fsS http://127.0.0.1:4024/v1/models \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY"

curl -sS -i http://127.0.0.1:4024/v1/chat/completions \
  -H "Authorization: Bearer $GEMROUTER_APP_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"Reply with OK."}],"max_tokens":128}'
```

For clients that take an OpenAI base URL, use `http://127.0.0.1:4024/v1`. The operator dashboard is at `/admin`. [Installation and initial configuration](docs/setup.md)

### Which model answered?

Check the HTTP status and returned model first. When present, `x-gemrouter-backend` identifies the provider and `x-gemrouter-backend-model` identifies the upstream model. If the request took another route, look for `x-gemrouter-fallback-from` and `x-gemrouter-fallback-reason`.

A provider pin can still allow a different model from the same provider. For example, a Gemini request can move from Helium to Hydrogen when the app has both grants and the configured policy allows fallback. [Routing rules and exceptions](docs/routing.md)

## Models and routing

| Workload | Entry point | Routing behavior |
|---|---|---|
| Text chat | `POST /v1/chat/completions`, `POST /v1/responses` | The default chain starts with `gemini-4-helium` → `gemini-4-hydrogen` → `gemini-3.8-flash` and skips models outside the app’s policy. Requests for a particular model start with that model when eligible. |
| Screen analysis and grounding | `POST /v1/vision` or native Gemini `generateContent` and `streamGenerateContent` | Grant models under **Vision** per app. Flash Lite uses the Lite chain for images and transcription. Computer Use falls back from 3.5 Flash Lite to Robotics ER 2 when granted. |
| Live audio and screen input | WebSocket `/live` | Grant Live models under **Vision**. Account and model fallback are available during setup. |
| Classification and scoring | `POST /v1beta/decisions` | Grant `gemini-decision-2` or `gemini-decision-1` under **Decision**. Returns typed answers and usage for text or inline media. |
| Optional text providers | Chat endpoints | NVIDIA NIM, configured Ollama servers and Codex each have their own routing rules. Codex requires provider enablement, a signed-in account and an app grant. |
| Images, video and embeddings | Dedicated endpoints | Availability depends on the configured provider. Gemini and local Ollama can serve embeddings. Local Ollama can also serve vision. Agnes can serve image and video generation. |

Gemini admission is tracked per **quota group and model**. Put keys from the same Google project in the same group. A catalog entry confirms that the provider lists a model. A successful inference also verifies that the project could use it at the time of the test. For billing and current project limits, consult the provider. Local counters and dashboard token estimates serve operational monitoring. [Routing and quota](docs/routing.md) · [Google rate limits](https://aistudio.google.com/docs/rate-limits)

## Documentation

| Task | Guide |
|---|---|
| Configure a desktop assistant and inspect Vision and Decision quotas | [Vision, Live and Decisions](docs/desktop.md) |
| Integrate an application, interpret fallback headers or handle errors | [Client API](docs/api.md) |
| Set up a new installation or choose configuration values | [Setup](docs/setup.md) · [Configuration](docs/configuration.md) |
| Understand model selection, account discovery and quota accounting | [Routing](docs/routing.md) · [Architecture and workflow, in Italian](docs/architecture-workflow.md) |
| Deploy the service, operate the dashboard or recover configuration | [Operations](docs/operations.md) |
| Connect a Codex account or manage its runtime | [Codex provider](docs/codex-account.md) · [Runtime updates](docs/codex-runtime-updates.md) |
| Check which Gemini models individual accounts can actually use | [Account census](docs/gemini-account-census.md) |

## Development

```sh
pnpm check
pnpm test
pnpm build
```

The test suite includes local HTTP fixtures for authentication, routing, quota accounting and fallback. `pnpm smoke` targets a running service and can send real inference requests. Choose the target and credentials before running it. [Operations](docs/operations.md)

The repository's non-commercial license covers eligible original material. Third-party components retain their respective terms. [Licensing scope](LICENSING.md) · [License](LICENSE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
