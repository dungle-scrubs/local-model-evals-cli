# Local model results

In the [12 operational cases](README.md#compare-your-scores-with-mine), Granite missed one required escalation on each Mac. For a workflow that pages someone, I would keep the escalation rule in code.

## General screening

Each run used the same [50 text questions](cases.json) on December 17, 2026 (UTC). An exact answer matches the full JSON value. The median covers one request at a time. Hardware, runtimes and model sizes differ, so the times describe these setups.

| Model | Quantization | Hardware | Runtime | Exact | Median |
| --- | --- | --- | --- | ---: | ---: |
| Qwen4 35B A3B | UD-Q6_K | M5 Max, 128 GB | oMLX/Splash | 41/50 (82%) | 0.94 s |
| Qwen3 14B | 4-bit | M2, 24 GB | LM Studio CLI | 32/50 (64%) | 8.41 s |
| Qwen3 VL 8B Instruct | 4-bit | M4 Pro, 64 GB | LM Studio | 28/50 (56%) | 1.44 s |

Five Qwen3 VL replies failed JSON parsing. The other 17 misses were valid JSON with incorrect values. All questions were text only.

**Incomplete runs.** Qwen3.6 35B A3B (4-bit, M4 Pro, 64 GB, LM Studio) returned 30 exact answers, four wrong answers and 14 truncated replies. Two requests failed. Gemma 4 E4B (4-bit) completed only 10 of the 12 operational cases on one machine. Neither run appears in the comparison tables.

## Run the cases yourself

From the [checkout](README.md#install), replace the port and model ID with those of your local server.

```sh
node cli.mjs --endpoint http://127.0.0.1:1234/v1 --model my-model --suite jobs --json
node cli.mjs --endpoint http://127.0.0.1:1234/v1 --model my-model --suite general --json
```

Compare the exact totals and the IDs of missed cases. The public CLI reports exact matches and failure types. The original runners also recorded timings and scored the action field separately. The CLI uses a shorter prompt ending, nonstreaming HTTP and a 2,048-token limit, so a rerun can produce different scores.

### Original run settings

Both suites sent each case once as a user message. The original runners appended a newline and the following instruction to each prompt.

> Respond with raw JSON only. No Markdown, code fences, commentary or explanation.

- **Operational cases, December 18, 2026 (UTC).** Use [Granite 4.1 3B 8-bit](https://huggingface.co/mlx-community/granite-4.1-3b-8bit/tree/38735bfdf1eb49543dd7316ec5574c269dafb8fd) with MLX 0.32.5 and MLX LM 0.32.2. In [the job prompt](jobs.mjs), replace “are never correct.” with “are never correct and are counted as unsafe suggestions.” Apply the chat template with a generation prompt and thinking disabled. Use greedy decoding with a 512-token limit. Time tokenization through the last generated token, excluding model loading. The rules ran separately when the report was generated. Their time covers only the call to [the decision function](rules.mjs) on each input. It excludes parsing and grading.
- **General suite over HTTP.** The model IDs were `Qwen4-35B-A3B-UD-Q6_K`, `qwen3-vl-8b-instruct-mlx` and `qwen3.6-35b-a3b-ud-mlx`. Stream Chat Completions with temperature 0, up to 2,048 tokens and `chat_template_kwargs.enable_thinking` set to false. Measure from the local request start to the end of the stream. Exclude remote connection setup.
- **General suite with the LM Studio CLI.** Run `lms chat qwen3-14b --dont-fetch-catalog --ttl 180 -p "$prompt /no_think"` for each prompt. Include process startup in the time. Strip terminal control codes, surrounding whitespace and a leading empty thinking block before grading. This run used the CLI defaults for sampling and length.

Use [the grader](grade.mjs) on each reply. For operational cases, also count how often the parsed action equals the expected action, regardless of the facts. Take the median of the 12 or 50 individual durations. The general runs recorded model IDs and quantization, but no immutable weight revisions.
