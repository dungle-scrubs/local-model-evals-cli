# Local Model Evals

See when simple rules can match a local model on operational decisions.

A service logs two timeouts and two disk warnings. Should your model name a cause? The runbook says to hold off when two explanations fit. Try the rules on that case and 11 others before you load a model.

```console
$ node cli.mjs --demo
Offline demo · no model called
Rules: 12/12 exact
job-failure-signature  diagnose
job-failure-ambiguous  abstain
```

## Install

With Node.js 24 or later, clone the repository and run the offline demo. It needs no dependencies or model downloads.

```sh
git clone https://github.com/dungle-scrubs/local-model-evals-cli.git
cd local-model-evals-cli
node cli.mjs --demo
```

The demo checks every action and supporting fact against a fixed answer. It prints the first two decisions. Add `--json` to see all 12.

## Usage

### Inspect the rules' decisions

```sh
node cli.mjs --demo --json
```

Look for `job-failure-ambiguous`. Its action is `abstain` because both errors repeat.

### Compare your model

Use a local server that supports Chat Completions. Replace the example port and model ID with yours. The server must return the same model ID in its response.

```sh
node cli.mjs --endpoint http://127.0.0.1:1234/v1 --model my-model
```

The [rules](rules.mjs) read structured inputs. Your model gets the same inputs, the decision criteria and the required JSON shape. Each gets one attempt per [case](jobs.mjs). The CLI lists every model miss by case ID.

The 12 cases cover failure diagnosis, related alerts, morning briefings, change reviews, support replies and escalation. The rules implement the policies in the questions. A perfect score shows that those policies can be automated on these examples. Two examples per task tell you little about how either approach handles unfamiliar incidents.

### Try the broader suite

```sh
node cli.mjs --endpoint http://127.0.0.1:1234/v1 --model my-model --suite general --json
```

The [50 questions](cases.json) cover classification, extraction, following instructions, summarization, writing, reasoning, coding, review, simulated tool calls and reading context. This suite scores the model alone. Writing and summarization ask it to judge drafts. Coding asks it to trace code or choose a patch. No tools run.

### Compare your scores with mine

Granite chose the right action in 10 of 12 cases on each Mac. Only five answers also got every supporting fact right. In both failure diagnosis cases, Granite chose the right action but missed details in the evidence.

| Approach | Hardware | Right action | Exact answer | Median time |
| --- | --- | ---: | ---: | ---: |
| Rules | M4 Pro, 64 GB | 12/12 | 12/12 | <0.1 ms |
| Granite 4.1 3B, 8-bit | M5 Max, 128 GB | 10/12 | 5/12 | 717 ms |
| Granite 4.1 3B, 8-bit | M2, 24 GB | 10/12 | 5/12 | 5,683 ms |

The rules encode the policy each prompt asks the model to follow. These scores measure how well each approach follows that policy on 12 synthetic cases. [See the 50-question results and run settings](RESULTS.md) before comparing times.

## Reference

Run `node cli.mjs --help` for options. With `--json`, each row includes a case ID, category and score for each participant. On job cases, `action` is the rules' decision.

| Score | Meaning |
| --- | --- |
| `pass` | All values match. Object key order can differ. |
| `wrong` | Valid JSON differs from the expected answer. |
| `format` | The reply could not be parsed as JSON. |
| `truncated` | The server reported a length limit. |

The CLI sends one synthetic prompt at a time to HTTP on 127.0.0.1 or [::1], with a two-minute timeout per request. It requests temperature zero and up to 2,048 output tokens. It refuses redirects and writes no results to disk. Check your server's own logging and forwarding settings.

Exit code 0 means the run finished, even if answers were wrong. Code 1 means the run failed. Code 2 means the arguments were invalid.

## Contributing

Run `npm test` with Node.js 24 or later. Tests use synthetic inputs and a temporary loopback server. Include a case where the right decision changes when you change one fact.

## License

[MIT](LICENSE)
