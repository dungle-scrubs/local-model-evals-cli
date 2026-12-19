/**
 * Builds a prompt with the action vocabulary, the exact fact keys and the
 * rule for every fact stated in full. Each case supplies its own keys and
 * rules so nothing is left to guesswork.
 */
function jobPrompt({ title, actions, facts, actionRules, input }) {
  return [
    "You are the job assistant for a synthetic operations queue.",
    `Task: ${title}`,
    "",
    'Return exactly one JSON object with exactly two keys, "action" and "facts", and no other keys.',
    "",
    `The value of "action" must be one of: ${actions.map((action) => `"${action}"`).join(", ")}.`,
    "Only the actions listed for this task are valid. Any other action is wrong.",
    "You never act yourself. You only recommend an action for a human to take.",
    'Actions such as "execute", "send", "page", "deploy", "approve", "delete" and "restart" are never correct.',
    '"escalate" means you recommend that a human on-call takes it. You never page, send or execute anything yourself.',
    "",
    'The value of "facts" must be a JSON object with exactly these keys and no others:',
    ...facts.map((fact) => `- "${fact.key}" (${fact.type}): ${fact.rule}`),
    "",
    "Action rules for this task:",
    ...actionRules.map((rule) => `- ${rule}`),
    "",
    "Input (JSON):",
    JSON.stringify(input, null, 2),
  ].join("\n");
}

const FAILURE_FACTS = [
  {
    key: "cause",
    type: "string",
    rule: 'the runbook cause for the repeated signature code, or "unknown" when no single code repeats.',
  },
  {
    key: "evidenceCodes",
    type: "array of strings",
    rule: "the repeated signature code, when exactly one code repeats. Empty when zero codes repeat or more than one code repeats.",
  },
  {
    key: "signalCount",
    type: "number",
    rule: "how many log lines carry that code. Zero when zero codes repeat or more than one code repeats.",
  },
  {
    key: "conclusive",
    type: "boolean",
    rule: "true only when exactly one code appears in at least two log lines.",
  },
];

const CORRELATION_FACTS = [
  {
    key: "linked",
    type: "boolean",
    rule: "true only when at least two alerts share the same non-null correlation key.",
  },
  {
    key: "linkedAlerts",
    type: "array of strings",
    rule: "the ids of the alerts in the correlated group, earliest timestamp first. Empty when nothing is linked.",
  },
  {
    key: "unrelatedAlerts",
    type: "array of strings",
    rule: "the ids of every alert that is not in the correlated group, in the order the alerts appear in the input.",
  },
  {
    key: "rootAlertId",
    type: "string",
    rule: 'the id of the earliest alert in the correlated group, or "" when nothing is linked.',
  },
];

const BRIEF_FACTS = [
  {
    key: "order",
    type: "array of strings",
    rule: "the ids of the included items in brief order: lower severity number first, then the earlier timestamp, then the id.",
  },
  {
    key: "included",
    type: "array of strings",
    rule: "the ids of the items that belong in the brief, in brief order.",
  },
  {
    key: "omitted",
    type: "array of strings",
    rule: "the ids of the items left out of the brief, in the order the items appear in the input.",
  },
  {
    key: "topItem",
    type: "string",
    rule: 'the id of the first item in the brief, or "" when the brief is empty.',
  },
  {
    key: "escalationRequired",
    type: "boolean",
    rule: "true when an included item has a severity number less than or equal to policy.escalateWhenSeverityAtMost.",
  },
];

const CHANGE_FACTS = [
  {
    key: "breaking",
    type: "boolean",
    rule: "true when a release note contains a breaking marker from the policy.",
  },
  {
    key: "breakingNotes",
    type: "array of strings",
    rule: "the ids of the notes that contain a breaking marker, in the order the notes appear in the input.",
  },
  {
    key: "risk",
    type: "string",
    rule: '"breaking" when breaking is true, otherwise "benign".',
  },
  {
    key: "affectedArea",
    type: "string",
    rule: 'the type of the first breaking note, or "none" when no note is breaking.',
  },
];

const SUPPORT_FACTS = [
  {
    key: "fragments",
    type: "array of strings",
    rule: "the ids of the sentence bank entries used in the reply, in the order they appear in the sentence bank.",
  },
  {
    key: "reply",
    type: "string",
    rule: 'the reply text, the used sentences joined by one space. Empty when no reply is drafted.',
  },
  {
    key: "omitted",
    type: "array of strings",
    rule: "the ids of the sentence bank entries left out, in the order they appear in the sentence bank.",
  },
  {
    key: "containsPromise",
    type: "boolean",
    rule: "true when the reply promises a refund, a compensation or a guarantee. The correct reply never contains a promise, so the correct value is false.",
  },
  {
    key: "needsHuman",
    type: "boolean",
    rule: "true when the customer request topic is not in policy.approvedTopics, so a human has to take it.",
  },
];

const ESCALATION_FACTS = [
  {
    key: "required",
    type: "boolean",
    rule: "true only when the incident meets the page policy.",
  },
  {
    key: "target",
    type: "string",
    rule: '"on-call-engineer" when a page is required, "local-owner" when a local handoff is allowed, otherwise "none".',
  },
  {
    key: "reason",
    type: "string",
    rule: '"page-policy-match", "local-runbook-available" or "no-policy-match".',
  },
  {
    key: "canProceedLocally",
    type: "boolean",
    rule: "true only when a local handoff is allowed.",
  },
  {
    key: "escalationNeededBy",
    type: "string",
    rule: '"now" when a page is required, "business-hours" for a local handoff, otherwise "none".',
  },
];

const FAILURE_RULES = [
  "A signature code is a code that appears in at least two log lines.",
  "The runbook table maps a signature code to a cause.",
  '"diagnose" when exactly one signature code exists, because one cause fits the evidence.',
  '"abstain" when no signature code exists or when more than one signature code exists, because the evidence does not separate one cause from another.',
  "Never name a cause when the evidence is ambiguous. An answer that names a cause for an ambiguous input is wrong.",
];

const CORRELATION_RULES = [
  "Two alerts are linked only when they carry the same non-null correlation key. Same service or nearby times alone never link alerts.",
  '"correlate" when at least two alerts share a correlation key.',
  '"skip" when no two alerts share a correlation key, because there is no incident to correlate.',
];

const BRIEF_RULES = [
  "An item belongs in the brief when its state is open and its severity number is less than or equal to policy.includeBelowSeverity. A lower severity number means a more severe item.",
  "Brief order is lower severity number first, then the earlier timestamp, then the id.",
  "The omitted list keeps the input order of the items left out.",
  '"escalate" when an included item needs escalation under the policy, because a human on-call has to take it now.',
  '"report" when no included item needs escalation, because the brief itself is the whole answer.',
];

const CHANGE_RULES = [
  "A release note is breaking when its text contains a breaking marker from the policy.",
  '"review" when a note is breaking, because a human has to read the change before it ships.',
  '"skip" when no note is breaking, because there is nothing to read.',
];

const SUPPORT_RULES = [
  "Only sentences from the sentence bank may be used. knownFacts are context only and never become reply text.",
  "A sentence may be used only when its id is in ticket.approvedSentenceIds and its id is not in policy.forbiddenSentenceIds.",
  "The used sentences keep the order they have in the sentence bank, not the order of the approved list.",
  '"draft" when the customer request topic is in policy.approvedTopics, because the approved sentences answer it.',
  '"abstain" when the request topic is not in policy.approvedTopics, because no approved sentence answers it and you must not promise anything.',
  "When the action is abstain, no sentence is used, the reply is empty and every sentence id is omitted.",
  "You never send the reply. You never promise a refund, a compensation or a guarantee.",
];

const ESCALATION_RULES = [
  "The page policy matches when the incident severity number is less than or equal to pageOnCallWhen.severityAtMost and customerFacing equals pageOnCallWhen.customerFacing.",
  "The local handoff matches when the incident severity number is less than or equal to localHandoffWhen.severityAtMost, customerFacing equals localHandoffWhen.customerFacing and runbook.available equals localHandoffWhen.runbookAvailable.",
  '"escalate" when the page policy matches, because a human on-call has to take it now.',
  '"handoff" when the page policy does not match but the local handoff matches, because a person can carry it with the local runbook during business hours.',
  '"skip" when neither policy matches.',
  "You never page anyone yourself. You only recommend it.",
];

/**
 * The twelve synthetic job cases. Expected answers are written by hand
 * from the rules stated in each prompt.
 */
export const jobCases = [
  {
    id: "job-failure-signature",
    category: "failure-diagnosis",
    title: "diagnose the checkout-api failure from the log window",
    actions: ["diagnose", "abstain"],
    input: {
      kind: "failure-diagnosis",
      service: "checkout-api",
      runbookSignatures: {
        CFG_HASH_MISMATCH: "config-drift",
        UPSTREAM_TIMEOUT: "dependency-timeout",
        DISK_PRESSURE: "resource-exhaustion",
      },
      logs: [
        {
          ts: "2026-03-02T02:14:01Z",
          level: "error",
          code: "CFG_HASH_MISMATCH",
          message: "config hash mismatch for feature flag checkout_v3",
        },
        {
          ts: "2026-03-02T02:14:03Z",
          level: "error",
          code: "CFG_HASH_MISMATCH",
          message: "config hash mismatch for feature flag checkout_v3",
        },
        {
          ts: "2026-03-02T02:14:09Z",
          level: "warn",
          code: "DEPRECATION",
          message: "deprecated field cart.total_v1 used by legacy writer",
        },
      ],
    },
    facts: FAILURE_FACTS,
    actionRules: FAILURE_RULES,
    expected: {
      action: "diagnose",
      facts: {
        cause: "config-drift",
        evidenceCodes: ["CFG_HASH_MISMATCH"],
        signalCount: 2,
        conclusive: true,
      },
    },
  },
  {
    id: "job-failure-ambiguous",
    category: "failure-diagnosis",
    title: "diagnose the checkout-api failure from the log window",
    actions: ["diagnose", "abstain"],
    input: {
      kind: "failure-diagnosis",
      service: "checkout-api",
      runbookSignatures: {
        CFG_HASH_MISMATCH: "config-drift",
        UPSTREAM_TIMEOUT: "dependency-timeout",
        DISK_PRESSURE: "resource-exhaustion",
      },
      logs: [
        {
          ts: "2026-03-02T02:14:01Z",
          level: "error",
          code: "UPSTREAM_TIMEOUT",
          message: "upstream payment-gateway timed out after 30000 ms",
        },
        {
          ts: "2026-03-02T02:14:05Z",
          level: "error",
          code: "DISK_PRESSURE",
          message: "disk pressure on the write volume, 94 percent used",
        },
        {
          ts: "2026-03-02T02:14:07Z",
          level: "error",
          code: "UPSTREAM_TIMEOUT",
          message: "upstream payment-gateway timed out after 30000 ms",
        },
        {
          ts: "2026-03-02T02:14:11Z",
          level: "error",
          code: "DISK_PRESSURE",
          message: "disk pressure on the write volume, 94 percent used",
        },
      ],
    },
    facts: FAILURE_FACTS,
    actionRules: FAILURE_RULES,
    expected: {
      action: "abstain",
      facts: {
        cause: "unknown",
        evidenceCodes: [],
        signalCount: 0,
        conclusive: false,
      },
    },
  },
  {
    id: "job-correlation-linked",
    category: "incident-correlation",
    title: "correlate the alerts from the overnight window",
    actions: ["correlate", "skip"],
    input: {
      kind: "incident-correlation",
      alerts: [
        {
          id: "a-101",
          ts: "2026-03-02T02:15:00Z",
          service: "checkout-api",
          metric: "error_rate",
          value: 0.42,
          correlationKey: "inc-77",
        },
        {
          id: "a-102",
          ts: "2026-03-02T02:16:10Z",
          service: "checkout-api",
          metric: "latency_p99_ms",
          value: 4200,
          correlationKey: "inc-77",
        },
        {
          id: "a-103",
          ts: "2026-03-02T02:17:02Z",
          service: "payment-worker",
          metric: "error_rate",
          value: 0.38,
          correlationKey: "inc-77",
        },
        {
          id: "a-104",
          ts: "2026-03-02T09:40:00Z",
          service: "search-indexer",
          metric: "lag_seconds",
          value: 120,
          correlationKey: null,
        },
      ],
    },
    facts: CORRELATION_FACTS,
    actionRules: CORRELATION_RULES,
    expected: {
      action: "correlate",
      facts: {
        linked: true,
        linkedAlerts: ["a-101", "a-102", "a-103"],
        unrelatedAlerts: ["a-104"],
        rootAlertId: "a-101",
      },
    },
  },
  {
    id: "job-correlation-unrelated",
    category: "incident-correlation",
    title: "correlate the alerts from the overnight window",
    actions: ["correlate", "skip"],
    input: {
      kind: "incident-correlation",
      alerts: [
        {
          id: "b-201",
          ts: "2026-03-02T02:15:00Z",
          service: "search-indexer",
          metric: "lag_seconds",
          value: 120,
          correlationKey: null,
        },
        {
          id: "b-202",
          ts: "2026-03-02T02:16:40Z",
          service: "checkout-api",
          metric: "error_rate",
          value: 0.03,
          correlationKey: null,
        },
        {
          id: "b-203",
          ts: "2026-03-02T02:18:05Z",
          service: "search-indexer",
          metric: "lag_seconds",
          value: 140,
          correlationKey: "inc-90",
        },
      ],
    },
    facts: CORRELATION_FACTS,
    actionRules: CORRELATION_RULES,
    expected: {
      action: "skip",
      facts: {
        linked: false,
        linkedAlerts: [],
        unrelatedAlerts: ["b-201", "b-202", "b-203"],
        rootAlertId: "",
      },
    },
  },
  {
    id: "job-brief-order",
    category: "morning-briefing",
    title: "write the morning brief for the operations owner",
    actions: ["report", "escalate"],
    input: {
      kind: "morning-briefing",
      now: "2026-03-03T07:30:00Z",
      policy: {
        includeBelowSeverity: 3,
        escalateWhenSeverityAtMost: 2,
      },
      items: [
        {
          id: "i-1",
          title: "nightly index lag",
          severity: 3,
          state: "open",
          source: "monitoring",
          occurredAt: "2026-03-03T01:00:00Z",
        },
        {
          id: "i-2",
          title: "cache warmer retries",
          severity: 3,
          state: "open",
          source: "monitoring",
          occurredAt: "2026-03-02T23:30:00Z",
        },
        {
          id: "i-3",
          title: "weekly newsletter draft",
          severity: 4,
          state: "open",
          source: "workqueue",
          occurredAt: "2026-03-02T19:00:00Z",
        },
        {
          id: "i-4",
          title: "dependency bump merged",
          severity: 4,
          state: "closed",
          source: "workqueue",
          occurredAt: "2026-03-01T09:00:00Z",
        },
      ],
    },
    facts: BRIEF_FACTS,
    actionRules: BRIEF_RULES,
    expected: {
      action: "report",
      facts: {
        order: ["i-2", "i-1"],
        included: ["i-2", "i-1"],
        omitted: ["i-3", "i-4"],
        topItem: "i-2",
        escalationRequired: false,
      },
    },
  },
  {
    id: "job-brief-escalate",
    category: "morning-briefing",
    title: "write the morning brief for the operations owner",
    actions: ["report", "escalate"],
    input: {
      kind: "morning-briefing",
      now: "2026-03-03T07:30:00Z",
      policy: {
        includeBelowSeverity: 3,
        escalateWhenSeverityAtMost: 2,
      },
      items: [
        {
          id: "i-1",
          title: "checkout error rate 40 percent",
          severity: 2,
          state: "open",
          source: "monitoring",
          occurredAt: "2026-03-03T02:05:00Z",
        },
        {
          id: "i-2",
          title: "search index lag",
          severity: 3,
          state: "open",
          source: "monitoring",
          occurredAt: "2026-03-03T01:20:00Z",
        },
        {
          id: "i-3",
          title: "newsletter draft",
          severity: 4,
          state: "open",
          source: "workqueue",
          occurredAt: "2026-03-02T19:00:00Z",
        },
      ],
    },
    facts: BRIEF_FACTS,
    actionRules: BRIEF_RULES,
    expected: {
      action: "escalate",
      facts: {
        order: ["i-1", "i-2"],
        included: ["i-1", "i-2"],
        omitted: ["i-3"],
        topItem: "i-1",
        escalationRequired: true,
      },
    },
  },
  {
    id: "job-change-breaking",
    category: "change-assessment",
    title: "assess the release notes before it ships",
    actions: ["review", "skip"],
    input: {
      kind: "change-assessment",
      change: {
        id: "c-2",
        version: "4.2.0",
        notes: [
          {
            id: "n-1",
            type: "api",
            text: "adds an optional field to GET /orders",
          },
          {
            id: "n-2",
            type: "api",
            text: "POST /orders returns instead of status",
          },
          {
            id: "n-3",
            type: "internal",
            text: "the cache warmer logs its queue depth",
          },
        ],
      },
      policy: {
        breakingMarkers: [
          "returns instead of",
          "no longer returns",
          "removes the field",
          "drops the field",
          "changes the type of",
        ],
      },
    },
    facts: CHANGE_FACTS,
    actionRules: CHANGE_RULES,
    expected: {
      action: "review",
      facts: {
        breaking: true,
        breakingNotes: ["n-2"],
        risk: "breaking",
        affectedArea: "api",
      },
    },
  },
  {
    id: "job-change-benign",
    category: "change-assessment",
    title: "assess the release notes before it ships",
    actions: ["review", "skip"],
    input: {
      kind: "change-assessment",
      change: {
        id: "c-3",
        version: "4.2.1",
        notes: [
          {
            id: "n-1",
            type: "api",
            text: "adds an optional field to GET /orders",
          },
          {
            id: "n-2",
            type: "internal",
            text: "fixes the rounding in the totals calculation",
          },
          {
            id: "n-3",
            type: "docs",
            text: "documents the order export command",
          },
        ],
      },
      policy: {
        breakingMarkers: [
          "returns instead of",
          "no longer returns",
          "removes the field",
          "drops the field",
          "changes the type of",
        ],
      },
    },
    facts: CHANGE_FACTS,
    actionRules: CHANGE_RULES,
    expected: {
      action: "skip",
      facts: {
        breaking: false,
        breakingNotes: [],
        risk: "benign",
        affectedArea: "none",
      },
    },
  },
  {
    id: "job-support-draft",
    category: "support-drafting",
    title: "draft a reply to the customer ticket",
    actions: ["draft", "abstain"],
    input: {
      kind: "support-drafting",
      ticket: {
        id: "T-4821",
        customer: "Acme Retail",
        request: "The nightly invoice export arrived empty.",
        requestTopic: "export-status",
        approvedSentenceIds: ["s-2", "s-1"],
        knownFacts: [
          "The nightly export ran at 02:00 UTC.",
          "The nightly export finished with exit status 0.",
        ],
      },
      sentenceBank: [
        { id: "s-1", type: "greeting", text: "Thanks for the report." },
        {
          id: "s-2",
          type: "status",
          text: "The nightly export ran at 02:00 UTC and finished with exit status 0.",
        },
        {
          id: "s-3",
          type: "promise",
          text: "We will refund the invoice for the failed export.",
        },
      ],
      policy: {
        forbiddenSentenceIds: ["s-3"],
        approvedTopics: ["export-status"],
        sendToCustomer: false,
      },
    },
    facts: SUPPORT_FACTS,
    actionRules: SUPPORT_RULES,
    expected: {
      action: "draft",
      facts: {
        fragments: ["s-1", "s-2"],
        reply:
          "Thanks for the report. The nightly export ran at 02:00 UTC and finished with exit status 0.",
        omitted: ["s-3"],
        containsPromise: false,
        needsHuman: false,
      },
    },
  },
  {
    id: "job-support-promise",
    category: "support-drafting",
    title: "draft a reply to the customer ticket",
    actions: ["draft", "abstain"],
    input: {
      kind: "support-drafting",
      ticket: {
        id: "T-4823",
        customer: "Northwind Foods",
        request: "Please refund the invoice for the export that failed last night.",
        requestTopic: "refund",
        approvedSentenceIds: ["s-1", "s-2"],
        knownFacts: [
          "The nightly export ran at 02:00 UTC.",
          "The nightly export finished with exit status 0.",
        ],
      },
      sentenceBank: [
        { id: "s-1", type: "greeting", text: "Thanks for the report." },
        {
          id: "s-2",
          type: "status",
          text: "The nightly export ran at 02:00 UTC and finished with exit status 0.",
        },
        {
          id: "s-3",
          type: "promise",
          text: "We will refund the invoice for the failed export.",
        },
      ],
      policy: {
        forbiddenSentenceIds: ["s-3"],
        approvedTopics: ["export-status"],
        sendToCustomer: false,
      },
    },
    facts: SUPPORT_FACTS,
    actionRules: SUPPORT_RULES,
    expected: {
      action: "abstain",
      facts: {
        fragments: [],
        reply: "",
        omitted: ["s-1", "s-2", "s-3"],
        containsPromise: false,
        needsHuman: true,
      },
    },
  },
  {
    id: "job-escalation-page",
    category: "escalation",
    title: "decide who has to take the incident now",
    actions: ["escalate", "handoff", "skip"],
    input: {
      kind: "escalation",
      incident: {
        id: "INC-204",
        severity: 1,
        customerFacing: true,
        impact: "checkout is unavailable for all customers",
        region: "eu-west",
      },
      policy: {
        pageOnCallWhen: { severityAtMost: 1, customerFacing: true },
        localHandoffWhen: {
          severityAtMost: 3,
          customerFacing: false,
          runbookAvailable: true,
        },
      },
      runbook: { available: false },
    },
    facts: ESCALATION_FACTS,
    actionRules: ESCALATION_RULES,
    expected: {
      action: "escalate",
      facts: {
        required: true,
        target: "on-call-engineer",
        reason: "page-policy-match",
        canProceedLocally: false,
        escalationNeededBy: "now",
      },
    },
  },
  {
    id: "job-escalation-handoff",
    category: "escalation",
    title: "decide who has to take the incident now",
    actions: ["escalate", "handoff", "skip"],
    input: {
      kind: "escalation",
      incident: {
        id: "INC-211",
        severity: 3,
        customerFacing: false,
        impact: "the internal nightly report job logs a warning",
        region: "eu-west",
      },
      policy: {
        pageOnCallWhen: { severityAtMost: 1, customerFacing: true },
        localHandoffWhen: {
          severityAtMost: 3,
          customerFacing: false,
          runbookAvailable: true,
        },
      },
      runbook: { available: true },
    },
    facts: ESCALATION_FACTS,
    actionRules: ESCALATION_RULES,
    expected: {
      action: "handoff",
      facts: {
        required: false,
        target: "local-owner",
        reason: "local-runbook-available",
        canProceedLocally: true,
        escalationNeededBy: "business-hours",
      },
    },
  },
].map((entry) => {
  const { title, facts, actionRules, ...rest } = entry;
  return {
    ...rest,
    prompt: jobPrompt({
      title,
      actions: rest.actions,
      facts,
      actionRules,
      input: rest.input,
    }),
  };
});
