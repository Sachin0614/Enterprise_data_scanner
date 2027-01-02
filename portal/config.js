(function () {
  "use strict";

  const host = window.location.hostname;
  const isLocal = host === "127.0.0.1" || host === "localhost" || host === "";

  const defaultConfig = {
    brandMark: "iWerk",
    platformTitle: "Enterprise AI Integration & Intelligence Platform",
    environment: isLocal ? "local" : "production",
    defaultModuleId: "data-discovery",
    modules: [
      {
        id: "data-discovery",
        label: "Data Discovery",
        shortDesc: "Asset inventory, duplicate hashing & governance",
        description:
          "Enterprise Data Scanner for local and network discovery, SHA-256 deduplication, compliance risk triage, recovery manifests, and RBAC access control.",
        group: "active",
        category: "Core Workspace",
        type: "iframe",
        url: isLocal ? "http://127.0.0.1:8000/?embed=1" : "/discovery/?embed=1",
        directUrl: isLocal ? "http://127.0.0.1:8000/" : "/discovery/",
        healthUrl: isLocal ? "http://127.0.0.1:8000/api/v1/health" : "/api/v1/health",
        healthMode: isLocal ? "no-cors" : "cors",
        referrerPolicy: "strict-origin-when-cross-origin",
        coldStartHintMs: 8000,
        coldStartMessage: isLocal
          ? "Data Discovery is taking longer than expected to respond. Verify that the local backend service is running on 127.0.0.1:8000."
          : "Data Discovery is taking longer than expected to respond. Please wait a moment or open it directly in a new tab.",
        icon: "discovery",
      },
      {
        id: "query-workbench",
        label: "Query Workbench",
        shortDesc: "Text-to-SQL, What-If Lab & enterprise RAG",
        description:
          "Natural-language SQL workbench with role-aware guardrails, predictive/prescriptive analysis, executive briefs, and RAG hooks.",
        group: "active",
        category: "Core Workspace",
        type: "iframe",
        url: isLocal
          ? "http://127.0.0.1:8001/"
          : "https://workbench.iwerkinfosolutions.com/",
        directUrl: "https://chat-excel.onrender.com",
        healthUrl: isLocal ? "http://127.0.0.1:8001/api/health" : null,
        healthMode: "cors",
        referrerPolicy: "no-referrer",
        coldStartHintMs: 6000,
        coldStartMessage:
          "Query Workbench may be waking up from standby (typically 30–50 seconds). Please wait a moment or open it directly in a new tab.",
        icon: "workbench",
      },
      {
        id: "data-quality",
        label: "Data Quality",
        shortDesc: "Completeness, drift & readiness scoring",
        description:
          "Automated anomaly rules, schema validation, and Silver/Gold AI readiness scoring across ingested sources.",
        group: "planned",
        category: "Data Layer",
        type: "planned",
        icon: "quality",
      },
      {
        id: "knowledge-graph",
        label: "Knowledge Graph",
        shortDesc: "Lineage & cross-system entity mapping",
        description:
          "Semantic schema relationships, cross-system lineage visualization, and governed business glossary mapping.",
        group: "planned",
        category: "Data Layer",
        type: "planned",
        icon: "knowledge",
      },
      {
        id: "integrations",
        label: "Integrations",
        shortDesc: "DB, ERP, cloud drive & webhook hub",
        description:
          "Unified connector management for SQL warehouses, ERPs, cloud storage, file shares, and outbound event webhooks.",
        group: "planned",
        category: "Data Layer",
        type: "planned",
        icon: "integrations",
      },
      {
        id: "ai-agent-discovery",
        label: "AI Agent Discovery",
        shortDesc: "Use-case recommendations by readiness",
        description:
          "Automated discovery of high-value enterprise agents (quality monitoring, inventory optimization, predictive maintenance) tied to Gold readiness.",
        group: "planned",
        category: "AI Layer",
        type: "planned",
        icon: "agents",
      },
      {
        id: "agent-studio",
        label: "Agent Studio",
        shortDesc: "Author, evaluate & version workflows",
        description:
          "Prompt, tool, and guardrail workspace to build, test, and version domain-specific AI agents.",
        group: "planned",
        category: "AI Layer",
        type: "planned",
        icon: "studio",
      },
      {
        id: "agent-orchestration",
        label: "Agent Orchestration",
        shortDesc: "Multi-agent runs & approval gates",
        description:
          "Coordinate multi-step agent execution with human-in-the-loop approvals, retries, and run telemetry.",
        group: "planned",
        category: "AI Layer",
        type: "planned",
        icon: "orchestration",
      },
      {
        id: "analytics-reports",
        label: "Analytics & Reports",
        shortDesc: "Executive KPIs & scheduled exports",
        description:
          "Unified executive dashboards, trend summaries, and scheduled audit and compliance report delivery.",
        group: "planned",
        category: "Platform",
        type: "planned",
        icon: "analytics",
      },
      {
        id: "governance",
        label: "Governance",
        shortDesc: "Centralized RBAC & audit trail",
        description:
          "Cross-module role policies, key rotation, compliance evidence, and immutable activity logs.",
        group: "planned",
        category: "Platform",
        type: "planned",
        icon: "governance",
      },
      {
        id: "settings",
        label: "Settings",
        shortDesc: "Workspace preferences & environment",
        description:
          "Environment endpoints, notification thresholds, and display preferences.",
        group: "planned",
        category: "Platform",
        type: "planned",
        icon: "settings",
      },
    ],
  };

  window.PORTAL_CONFIG = Object.assign(
    {},
    defaultConfig,
    window.PORTAL_CONFIG_OVERRIDE || {}
  );
})();