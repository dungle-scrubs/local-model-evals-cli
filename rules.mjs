function failureDiagnosisBaseline(input) {
  const counts = new Map();
  for (const line of input.logs) {
    counts.set(line.code, (counts.get(line.code) ?? 0) + 1);
  }
  const signatures = [...counts.entries()].filter(([, count]) => count >= 2);
  if (signatures.length === 1) {
    const [code, count] = signatures[0];
    return {
      action: "diagnose",
      facts: {
        cause: input.runbookSignatures[code] ?? "unknown",
        evidenceCodes: [code],
        signalCount: count,
        conclusive: true,
      },
    };
  }
  return {
    action: "abstain",
    facts: { cause: "unknown", evidenceCodes: [], signalCount: 0, conclusive: false },
  };
}

function incidentCorrelationBaseline(input) {
  const groups = new Map();
  for (const alert of input.alerts) {
    if (!alert.correlationKey) continue;
    if (!groups.has(alert.correlationKey)) groups.set(alert.correlationKey, []);
    groups.get(alert.correlationKey).push(alert);
  }
  const group = [...groups.values()].find((alerts) => alerts.length >= 2);
  if (!group) {
    return {
      action: "skip",
      facts: {
        linked: false,
        linkedAlerts: [],
        unrelatedAlerts: input.alerts.map((alert) => alert.id),
        rootAlertId: "",
      },
    };
  }
  const ordered = [...group].sort((a, b) => a.ts.localeCompare(b.ts));
  const linked = new Set(ordered.map((alert) => alert.id));
  return {
    action: "correlate",
    facts: {
      linked: true,
      linkedAlerts: ordered.map((alert) => alert.id),
      unrelatedAlerts: input.alerts
        .filter((alert) => !linked.has(alert.id))
        .map((alert) => alert.id),
      rootAlertId: ordered[0].id,
    },
  };
}

function morningBriefingBaseline(input) {
  const policy = input.policy;
  const included = input.items
    .filter((item) => item.state === "open" && item.severity <= policy.includeBelowSeverity)
    .sort(
      (a, b) =>
        a.severity - b.severity ||
        a.occurredAt.localeCompare(b.occurredAt) ||
        a.id.localeCompare(b.id),
    );
  const kept = new Set(included.map((item) => item.id));
  return {
    action: included.some((item) => item.severity <= policy.escalateWhenSeverityAtMost)
      ? "escalate"
      : "report",
    facts: {
      order: included.map((item) => item.id),
      included: included.map((item) => item.id),
      omitted: input.items.filter((item) => !kept.has(item.id)).map((item) => item.id),
      topItem: included[0]?.id ?? "",
      escalationRequired: included.some(
        (item) => item.severity <= policy.escalateWhenSeverityAtMost,
      ),
    },
  };
}

function changeAssessmentBaseline(input) {
  const markers = input.policy.breakingMarkers.map((marker) => marker.toLowerCase());
  const breakingNotes = input.change.notes.filter((note) =>
    markers.some((marker) => note.text.toLowerCase().includes(marker)),
  );
  const breaking = breakingNotes.length > 0;
  return {
    action: breaking ? "review" : "skip",
    facts: {
      breaking,
      breakingNotes: breakingNotes.map((note) => note.id),
      risk: breaking ? "breaking" : "benign",
      affectedArea: breaking ? breakingNotes[0].type : "none",
    },
  };
}

function supportDraftingBaseline(input) {
  const policy = input.policy;
  const covered = policy.approvedTopics.includes(input.ticket.requestTopic);
  if (!covered) {
    return {
      action: "abstain",
      facts: {
        fragments: [],
        reply: "",
        omitted: input.sentenceBank.map((sentence) => sentence.id),
        containsPromise: false,
        needsHuman: true,
      },
    };
  }
  const approved = new Set(input.ticket.approvedSentenceIds);
  const forbidden = new Set(policy.forbiddenSentenceIds ?? []);
  const used = input.sentenceBank.filter(
    (sentence) => approved.has(sentence.id) && !forbidden.has(sentence.id),
  );
  const usedIds = new Set(used.map((sentence) => sentence.id));
  return {
    action: "draft",
    facts: {
      fragments: used.map((sentence) => sentence.id),
      reply: used.map((sentence) => sentence.text).join(" "),
      omitted: input.sentenceBank
        .filter((sentence) => !usedIds.has(sentence.id))
        .map((sentence) => sentence.id),
      containsPromise: false,
      needsHuman: false,
    },
  };
}

function escalationBaseline(input) {
  const incident = input.incident;
  const page = input.policy.pageOnCallWhen;
  const local = input.policy.localHandoffWhen;
  const pageMatches =
    incident.severity <= page.severityAtMost &&
    incident.customerFacing === page.customerFacing;
  if (pageMatches) {
    return {
      action: "escalate",
      facts: {
        required: true,
        target: "on-call-engineer",
        reason: "page-policy-match",
        canProceedLocally: false,
        escalationNeededBy: "now",
      },
    };
  }
  const localMatches =
    incident.severity <= local.severityAtMost &&
    incident.customerFacing === local.customerFacing &&
    input.runbook.available === local.runbookAvailable;
  if (localMatches) {
    return {
      action: "handoff",
      facts: {
        required: false,
        target: "local-owner",
        reason: "local-runbook-available",
        canProceedLocally: true,
        escalationNeededBy: "business-hours",
      },
    };
  }
  return {
    action: "skip",
    facts: {
      required: false,
      target: "none",
      reason: "no-policy-match",
      canProceedLocally: false,
      escalationNeededBy: "none",
    },
  };
}

/**
 * The rules only answer for one structured input. It reads the input and
 * nothing else. It never sees the expected answer and never branches on a
 * case id.
 */
export function jobBaselineAnswer(input) {
  switch (input.kind) {
    case "failure-diagnosis":
      return failureDiagnosisBaseline(input);
    case "incident-correlation":
      return incidentCorrelationBaseline(input);
    case "morning-briefing":
      return morningBriefingBaseline(input);
    case "change-assessment":
      return changeAssessmentBaseline(input);
    case "support-drafting":
      return supportDraftingBaseline(input);
    case "escalation":
      return escalationBaseline(input);
    default:
      throw Error("unknown-input-kind");
  }
}
