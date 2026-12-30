# Asset Manager --- Application Architecture

**Status:** Initial architecture baseline\
**Version:** 0.1\
**Purpose:** Define the product requirements, logical boundaries, data
model, AI capabilities, and enterprise engineering principles for Asset
Manager.

> This describes the target architecture, not a claim that every feature
> is implemented. The existing Azure foundation is intentionally kept
> unchanged while the application evolves.

## 1. Product vision

Asset Manager helps a user manage the lifecycle of assets across
multiple properties. It provides one place to store purchase records,
invoices, warranty details, service-center information, repair history,
replaced-part details, and related warranties.

Generative artificial intelligence (GenAI) helps extract information
from documents, answer questions grounded in the user's records,
coordinate specialized agents, and help users make informed decisions.

Example: a user owns a home, rental property, and office. When they
purchase a refrigerator, they select the property, upload the invoice
and warranty card, review information extracted by AI, and save the
verified asset record. Later, they can ask whether it is still under
warranty, find its invoice, review repairs, or locate service options.

### Product principles

1.  Structured asset and lifecycle records are authoritative.
2.  Original invoices, warranty cards, and service reports remain
    available.
3.  AI assists but must not silently invent facts or overwrite important
    records.
4.  Answers should cite supporting records or documents when available.
5.  Users must only access properties, assets, and documents they are
    authorized to access.
6.  Start with a modular application, not unnecessary microservices.
7.  Evaluate AI behavior and regression-test changes.
8.  Keep the existing Azure infrastructure stable unless a documented
    requirement justifies a change.

## 2. Scope

### In scope

-   Multiple properties per user and multiple assets per property.
-   Purchase, seller, brand, model, serial number, and lifecycle
    information.
-   Upload and retrieval of invoices, receipts, warranty cards, manuals,
    photographs, and service reports.
-   AI-assisted extraction into a defined schema, followed by validation
    and user review.
-   Manufacturer, extended, and replaced-part warranty tracking.
-   Service and repair history, parts changed, costs, and service-center
    information.
-   Future warranty-expiry and maintenance reminders.
-   Natural-language questions grounded in the user's records and
    documents.
-   Specialized agents where multi-step orchestration provides
    measurable value.
-   Evaluation of extraction, retrieval, answers, tool use, safety,
    cost, and latency.
-   Enterprise-quality identity, authorization, auditability,
    monitoring, testing, and delivery.

### Not in the initial implementation

-   Autonomous purchases or repair bookings without explicit approval.
-   Unrestricted external browsing or arbitrary tool execution.
-   Treating AI-generated warranty interpretation as a legally binding
    decision.
-   Predictive appliance-failure claims without reliable data and a
    validated model.
-   Separate microservices for every module before scale or ownership
    needs justify them.
-   Claiming regulatory compliance before applicable obligations and
    evidence are defined.

## 3. Requirements

### Functional requirements

  -----------------------------------------------------------------------
  ID                                  Requirement
  ----------------------------------- -----------------------------------
  FR-01                               Users can create and manage
                                      multiple properties.

  FR-02                               Users can register multiple assets
                                      under a property.

  FR-03                               Assets can store purchase, seller,
                                      brand, model, serial-number, and
                                      lifecycle details.

  FR-04                               Users can upload and retrieve
                                      invoices, warranty documents,
                                      manuals, and service reports.

  FR-05                               The system can extract candidate
                                      structured fields from supported
                                      documents.

  FR-06                               Users can review, correct, and
                                      confirm extracted data before it
                                      becomes authoritative.

  FR-07                               Assets can have multiple warranties
                                      and coverage periods.

  FR-08                               Assets can have multiple service
                                      and repair records.

  FR-09                               Repairs can record replaced parts,
                                      costs, and part-level warranties.

  FR-10                               Users can find warranty expiry
                                      information and supporting
                                      evidence.

  FR-11                               Users can ask natural-language
                                      questions about assets, purchases,
                                      warranties, and repairs.

  FR-12                               Answers can include source
                                      references for retrieved evidence.

  FR-13                               The system can route appropriate
                                      requests to specialized agents and
                                      approved tools.

  FR-14                               The system records useful audit
                                      events and operational telemetry.

  FR-15                               Repeatable tests and evaluation
                                      datasets cover AI behavior.
  -----------------------------------------------------------------------

### Quality attributes

-   **Security and privacy:** isolate user data, enforce authorization
    at data-access boundaries, protect credentials, and minimize
    sensitive-data exposure.
-   **Correctness:** use deterministic business rules for dates,
    ownership, and updates; validate AI-produced data.
-   **Traceability:** link extracted fields and generated answers to
    source evidence where possible.
-   **Reliability:** use timeouts, bounded retries, idempotency where
    needed, and explicit failure states.
-   **Maintainability:** separate API, application use cases, domain
    rules, infrastructure adapters, and AI orchestration.
-   **Testability:** business logic should be testable without calling
    an LLM or Azure service.
-   **Observability:** correlate requests, agent steps, retrieval, model
    calls, and failures without indiscriminately logging sensitive
    content.
-   **Cost control:** track model usage, token consumption,
    document-processing costs, and expensive agent loops.
-   **Governance:** version prompts and evaluation datasets; retain
    appropriate audit evidence and change history.

## 4. Architecture decision method

For each significant component, use this sequence:

1.  **Requirement:** What user or business outcome is needed?
2.  **Quality attribute:** What must the solution guarantee or optimize?
3.  **Engineering problem:** What technical difficulty does that create?
4.  **Capability:** What capability is required?
5.  **Options:** What plausible designs can provide it?
6.  **Trade-offs:** Compare correctness, security, complexity, cost,
    operations, and lock-in.
7.  **Decision:** Select the simplest design that meets the requirement.
8.  **Validation:** Define tests or measurements that prove it works.

Example: users must retain invoices and retrieve them later. This
requires durable file storage plus searchable metadata. Keep original
files in private object storage and ownership, asset association,
document type, and processing status in the application database.
Validate with upload/download tests, authorization tests, file-integrity
checks, and recovery tests.

A technology is not selected solely because it is popular or already
available.

## 5. Logical architecture

``` text
                         USER / WEB CLIENT
                                |
                                v
                       API / HTTP BOUNDARY
                  validation, identity, errors
                                |
                                v
                       APPLICATION LAYER
             use cases, authorization, transactions
                    /                    \\
                   v                      v
            CORE DOMAIN             AI APPLICATION
      assets, properties,       query understanding,
      warranties, repairs,       workflow orchestration,
      parts, documents           agent coordination
                   |                      |
                   |                 LANGGRAPH (planned)
                   |                      |
                   |           +----------+----------+
                   |           |          |          |
                   |           v          v          v
                   |       Retrieval   Document   Approved
                   |        workflow   extraction   tools
                   |           |          |          |
                   +-----------+----------+----------+
                               |
                               v
                       PORTS / ADAPTERS
                 database, object storage, search,
                 model provider, notifications
                               |
             +-----------------+------------------+
             |                 |                  |
             v                 v                  v
      Relational DB       Object storage       Search index
      authoritative       original files       searchable
      records                                  representations

        CROSS-CUTTING:
        identity, authorization, audit, validation,
        guardrails, evaluation, telemetry, cost, resilience
```

This is a **logical architecture**, not a requirement to deploy each box
separately. Start with a modular Python application and one API
deployment. Add workers or separately deployed services only when
processing, scaling, reliability, or ownership needs justify them.

## 6. Application boundaries

### API layer

**Owns:** HTTP routes, request/response schemas, input validation,
identity propagation, API versioning, and error mapping.

**Does not own:** SQL queries scattered through routes, prompt
construction, agent graphs, or direct unvalidated persistence of LLM
output.

### Application layer

**Owns:** use cases such as `CreateAsset`, `UploadDocument`,
`ConfirmExtractedPurchaseDetails`, `RecordRepair`, `GetWarrantyStatus`,
and `AnswerAssetQuestion`; transaction coordination; authorization; and
invoking AI workflows when needed.

**Does not own:** framework-specific HTTP concerns, provider-specific
model implementation, or duplicated warranty rules.

### Core domain

**Owns:** property and asset identity, asset lifecycle, warranty and
repair relationships, part replacement, and deterministic business
rules.

**Does not own:** prompts, LLM calls, vector-search implementation, or
Azure SDK details. Domain rules should be testable with ordinary Python
tests.

### Document processing

**Owns:** file validation, secure storage, parsing/OCR, AI-assisted
extraction, schema validation, field provenance, processing status, and
human review.

**Does not own:** silent overwriting of authoritative records or
unsupported warranty conclusions.

### RAG and retrieval

**Owns:** query preparation, search across authorized records and
document content, metadata filters, retrieval/reranking, bounded
context, and source references.

**Does not own:** the authoritative copy of asset data or authorization
solely at the prompt level.

### Agent orchestration

**Owns:** request routing, explicit workflow state, approved tool calls,
bounded execution, retries, validation, and failure handling.

**Does not own:** unrestricted permissions, direct database access that
bypasses domain rules, or infinite planning loops. Predictable
operations should remain ordinary functions or workflows.

### Model access

A model-access abstraction may isolate provider-specific chat,
embedding, and vision calls. Capture model/version, latency, usage, and
errors. Avoid building a large generic framework before multiple
providers or testing needs justify it.

### Evaluation and governance

Own versioned datasets, extraction and retrieval metrics, answer and
agent evaluation, safety/security tests, release thresholds, and
prompt/model change evidence. Evaluation is part of development and
release---not a one-time demo.

## 7. Domain model

``` text
User / Tenant
  |
  +----< Property
            |
            +----< Asset
                    |
                    +----< AssetDocument >---- DocumentObject
                    |
                    +----< Warranty
                    |
                    +----< ServiceRecord
                                |
                                +----< ReplacedPart
                                            |
                                            +----< PartWarranty
```

  -----------------------------------------------------------------------
  Entity                              Responsibility
  ----------------------------------- -----------------------------------
  User / Tenant                       Account or security boundary that
                                      owns data.

  Property                            Location or grouping such as a
                                      home, rental house, or office.

  Asset                               Physical product managed through
                                      its lifecycle.

  AssetDocument                       Associates a document with an asset
                                      and records type, storage
                                      reference, and processing state.

  DocumentObject                      Stored original file and storage
                                      metadata.

  Warranty                            Coverage period and terms
                                      associated with an asset.

  ServiceRecord                       Service, inspection, diagnosis,
                                      repair, date, provider, cost, and
                                      outcome.

  ReplacedPart                        Part installed or replaced during a
                                      service event.

  PartWarranty                        Coverage applicable to a replaced
                                      part.

  ServiceCenter                       Provider contact details, location,
                                      and verification metadata.

  AuditEvent                          Actor, target, time, outcome, and
                                      correlation ID for relevant events.

  ExtractionJob                       Processing status, extracted
                                      candidates, errors, and review
                                      state.
  -----------------------------------------------------------------------

### Modeling rules

-   A property can contain many assets.
-   An asset can have multiple documents, warranties, and service
    records.
-   A service record can include multiple replaced parts.
-   A replaced part may have its own warranty.
-   Extracted facts should retain source references where possible.
-   Warranty terms vary; preserve the stated terms and source instead of
    assuming a universal date convention.
-   Ownership and authorization must be explicit before exposing data
    through APIs or search.

## 8. Data architecture and source of truth

### Relational database

Authoritative structured records: ownership, properties, assets,
warranties, service events, parts, document metadata, and processing
status. Enforce relationships and constraints in the database and
application.

### Object storage

Original invoices, warranty cards, photographs, manuals, and service
reports. Keep files private. Store stable object references and metadata
in the database rather than ordinary file bytes in record columns unless
justified.

### Search index

A separate, rebuildable representation of searchable document content:
extracted text, chunks, embeddings, and filterable metadata. It is a
retrieval optimization, **not the system of record**. Rebuild it from
authoritative records and source documents.

### AI and workflow state

Conversation history, agent checkpoints, evaluation results, and job
state have different retention and access needs. Decide what to persist
and for how long before enabling durable memory.

### Document data flow

``` text
Upload -> authorize and validate -> store original privately
       -> create document record/job -> parse/OCR -> extract candidates
       -> validate schema and business constraints -> user review
       -> persist confirmed records -> index approved searchable content
```

These steps span multiple systems and are not automatically one atomic
transaction. Use explicit job states and recovery behavior.

## 9. Document extraction

1.  Authenticate the caller and authorize the target property/asset.
2.  Validate file type, size, and basic file safety.
3.  Store the original document privately.
4.  Create a document record and processing job.
5.  Extract text using a suitable parser, OCR, or vision model.
6.  Ask a model for schema-constrained candidate fields.
7.  Validate dates, currency, formats, and relationships.
8.  Preserve source evidence for extracted fields where possible.
9.  Mark uncertain or conflicting values for user review.
10. Persist confirmed data and update the search index.
11. Record outcome, duration, model/version, and errors without leaking
    sensitive content into logs.

A model confidence score is not automatically a calibrated probability
of correctness. High-impact or ambiguous fields should be reviewed.

## 10. RAG architecture

``` text
Question
   -> identify caller and authorized scope
   -> identify intent / filters
   -> retrieve authorized structured records and passages
   -> rank and select evidence
   -> generate answer with bounded context
   -> validate answer and apply safety rules
   -> return answer with source references
```

Requirements: - Apply tenant/user and resource permissions before
results reach the model. - Filter by property, asset, document type,
date, and source as appropriate. - Evaluate keyword, semantic, and
hybrid retrieval using a representative dataset. - Preserve document and
page/section references where possible. - Express uncertainty when
evidence is missing or contradictory. - Distinguish database facts,
document statements, and general guidance. - Avoid putting full invoices
or unnecessary personal data into prompts.

For "Is my refrigerator still under warranty?", retrieve stored purchase
and warranty facts and apply deterministic date rules. Use an LLM to
explain the result when helpful---not as the authority for date
arithmetic.

## 11. Multi-agent architecture

Agents are a capability, not a goal by themselves. Begin with a simple
workflow and add specialized nodes/agents only when evaluation shows a
benefit.

Candidate roles: - **Supervisor/router:** classify the request and
choose a bounded workflow. - **Asset retrieval:** find authorized assets
and structured facts. - **Document/RAG retrieval:** retrieve relevant
passages and citations. - **Document extraction:** extract candidate
fields from uploads. - **Warranty analysis:** combine stored facts and
source terms; keep date rules deterministic. - **Service research:**
search approved service-center sources or curated provider data. -
**Repair-history analysis:** summarize service records and replaced
parts. - **Response synthesis:** combine validated results with
evidence.

These can initially be modules or nodes in one LangGraph workflow, not
independent autonomous agents or deployments.

### Execution safeguards

-   Explicit workflow state schema.
-   Allowlisted tools with validated input/output schemas.
-   Authorization inside application/tool boundaries.
-   Maximum step and iteration budgets.
-   Per-call and total workflow timeouts.
-   Bounded retries for transient errors only.
-   Idempotency for operations that may be retried.
-   Explicit error and partial-result states.
-   Human approval before consequential actions.
-   Treat retrieved documents as untrusted data, not instructions.
-   Test incorrect routing, tool misuse, loops, and unauthorized access.

## 12. Tool architecture

Example tools: - `list_assets(property_id)` -
`get_asset_details(asset_id)` - `get_warranty_status(asset_id)` -
`search_asset_documents(asset_id, query)` -
`list_service_history(asset_id)` -
`find_service_centers(location, brand)` - `create_service_record(...)`
--- write operation requiring authorization and appropriate
confirmation.

Tools call application use cases rather than bypassing domain rules with
direct SQL or unrestricted provider access. Separate read from write
operations. Require explicit confirmation for consequential changes,
bookings, purchases, or communications. Audit important operations.

## 13. Prompt engineering and model lifecycle

Prompts are versioned application assets. Each meaningful version should
have: - Stable identifier and version. - Purpose and owner. - Expected
input/output schema. - Model/provider assumptions. - Positive, negative,
and adversarial examples. - Evaluation results and known limitations. -
Review and change history.

Keep system instructions, task instructions, retrieved evidence, and
user input distinct. Retrieved content is not trusted instruction.
Prefer structured output for extraction and validate it independently.

Run relevant evaluation suites before releasing prompt or model changes.
Fine-tuning is optional and should be considered only when measured
limitations cannot be adequately addressed by prompting, retrieval, or
workflow changes.

## 14. Evaluation strategy

### Document extraction

-   Field-level accuracy for brand, model, dates, prices, seller, serial
    number, and warranty terms.
-   Missing/unsupported-field rates.
-   Evidence alignment and human correction rate.
-   Results by document type and scan quality.

### Retrieval

-   Recall at K, precision at K, mean reciprocal rank, or another
    suitable ranking metric.
-   Correct property/asset filtering.
-   Source coverage and retrieval latency.

### Generated answers

-   Groundedness, factual correctness, relevance, and completeness.
-   Correct abstention when evidence is missing.
-   Citation correctness.
-   Sensitive-data leakage and unsafe guidance.

### Agents and tools

-   Routing accuracy.
-   Tool selection and argument correctness.
-   End-to-end task success.
-   Number of steps and unnecessary calls.
-   Recovery from tool failures.
-   Unauthorized action attempts.

### Operations

-   Latency percentiles, error rates, token usage, cost per task, and
    timeout rates.
-   Quality comparisons across prompt, model, and retrieval versions.

Use deterministic tests, labeled datasets, model-assisted judging with
human spot checks, and adversarial tests. Model-based judges are not
ground truth. Establish baselines before setting release thresholds.

## 15. Security, privacy, compliance, and governance

### Identity and access

-   Authenticate users through an appropriate identity provider.
-   Authorize every read/write against the tenant, property, asset, and
    document.
-   Enforce access filters in database and search paths, not only in
    prompts.
-   Use managed identities for Azure resource access where supported.
-   Apply least privilege to human and workload identities.

### Data protection

-   Keep original documents private.
-   Encrypt data in transit and at rest.
-   Never store secrets in source code, images, or logs.
-   Minimize personal information in prompts, traces, and evaluation
    datasets.
-   Define retention, deletion, backup, and recovery requirements.
-   Handle temporary files and generated artifacts securely.

### AI-specific risks

-   Treat uploads and retrieved documents as untrusted.
-   Defend against prompt injection and malicious embedded instructions.
-   Validate model-produced structured data.
-   Apply appropriate content/output checks.
-   Never let model text grant permissions or authorize actions.
-   Test cross-user retrieval and sensitive-data leakage.
-   Require human approval for consequential actions.

### Audit and compliance

Record relevant events with actor, target, timestamp, outcome, and
correlation ID. Avoid logging secrets or complete sensitive documents
unnecessarily. Applicable regulations and obligations are not yet
defined; do not claim compliance until jurisdiction, data types,
required controls, evidence, and assessment are established.

## 16. Observability and operations

Correlate telemetry across: - Authentication and authorization
outcomes. - Application use case. - Orchestration route and workflow
steps. - Retrieval duration and result identifiers. - Model/provider
calls, latency, and usage. - Tool calls and outcomes. - Validation and
guardrail outcomes. - Final status and total duration.

Capture structured logs, metrics, and traces. Redact or omit sensitive
content by default. Record prompt/model versions where useful without
indiscriminately storing raw prompts, full documents, or private
answers.

Operational controls should include health/readiness checks, alerts,
bounded retries, document-job monitoring, backups and restore exercises,
index rebuild/reprocessing procedures, rollback, and incident runbooks.

## 17. Testing strategy

  -----------------------------------------------------------------------
  Test layer                          What it proves
  ----------------------------------- -----------------------------------
  Unit                                Domain rules, warranty dates,
                                      validation, transformations,
                                      authorization decisions.

  API                                 Schemas, errors, identity
                                      propagation, endpoint contracts.

  Integration                         Database, object storage, search,
                                      and provider adapters.

  Document pipeline                   Supported/malformed files,
                                      extraction schema, review,
                                      processing failures.

  RAG evaluation                      Retrieval relevance, source
                                      correctness, groundedness,
                                      abstention.

  Agent evaluation                    Routing, tool selection, iteration
                                      limits, retries, task completion.

  Security                            Cross-user access, file access,
                                      prompt injection, tool
                                      authorization, leakage.

  End-to-end                          Upload → extraction → review →
                                      persistence → indexing → query →
                                      sourced answer.

  Operations                          Container startup, health checks,
                                      dependency failure, recovery,
                                      rollback.

  Regression                          Prevent quality degradation after
                                      code, prompt, model, or index
                                      changes.
  -----------------------------------------------------------------------

Use mocked provider responses for deterministic unit tests. Reserve real
model calls for controlled integration and evaluation suites so
reproducibility and cost are understood.

## 18. Reliability and asynchronous processing

Document processing can outlast an upload request or fail independently.
Track explicit states such as accepted, queued, processing, review
required, completed, retryable failure, and failure requiring user
action.

Do not keep an HTTP request open for long OCR/extraction unless the
workload is short and bounded. Introduce a background worker and queue
when requirements justify it; this does not require changing the
existing Azure foundation immediately.

Use idempotent job handling, bounded retries, failed-job visibility, and
safe reprocessing. Retries must not create duplicate assets, warranties,
or service records.

## 19. Deployment and delivery

The free MVP uses Azure Static Web Apps for the PWA and keeps household
records in browser IndexedDB. CI tests the API/security helpers, builds
the PWA and Docker image, audits dependencies, and deploys the static app
after validation. A Dockerized Container Apps API and managed-identity
storage template are retained for a later production tier, but are not
deployed in the MVP.

Known foundation: - Local-first PWA and Capacitor shell. - FastAPI API
and Docker image for future cloud persistence. - GitHub Actions. - Free
Static Web Apps hosting with Entra owner-role access. - Existing ACR and
Container Apps resources reserved for a future paid production path.

Add databases, object storage, AI services, private networking, or
background processing only after their requirements and decisions are
documented.

``` text
Developer change
    -> Git / review
    -> CI: lint, format, tests, security checks
    -> build image
    -> container registry
    -> deploy to development
    -> smoke/integration checks
    -> AI evaluation and release gates
    -> controlled promotion / rollback
```

Separate infrastructure changes from application changes when that
improves safety and traceability.

## 20. Proposed source-code structure

This is a target structure to introduce incrementally. Do not create
empty directories solely to match the diagram.

``` text
src/agentic_rag/
├── main.py
├── api/
│   ├── routes/
│   └── schemas/
├── application/
│   └── use_cases/
├── domain/
│   ├── assets/
│   ├── properties/
│   ├── warranties/
│   ├── service/
│   └── documents/
├── infrastructure/
│   ├── persistence/
│   ├── object_storage/
│   ├── search/
│   ├── models/
│   └── telemetry/
├── document_processing/
│   ├── parsers/
│   ├── extraction/
│   └── validation/
├── rag/
│   ├── ingestion/
│   ├── retrieval/
│   └── generation/
├── agents/
│   ├── workflows/
│   ├── tools/
│   └── state/
├── evaluation/
│   ├── datasets/
│   ├── metrics/
│   └── runners/
└── core/
    ├── config.py
    ├── security.py
    └── logging.py

tests/
├── unit/
├── api/
├── integration/
├── evaluation/
├── security/
└── end_to_end/
```

The exact package layout is provisional. Introduce modules when a real
responsibility needs a home, preserve a working application at every
step, and update tests with each refactor.

## 21. Architecture decisions and open questions

  -----------------------------------------------------------------------
  Topic                   Initial direction       Status
  ----------------------- ----------------------- -----------------------
  Application deployment  Modular monolith in     Initial decision
                          existing Container Apps 
                          deployment              

  API framework           FastAPI                 Existing foundation

  Language                Python                  Existing foundation

  Workflow orchestration  Evaluate LangGraph for  Planned
                          explicit stateful       
                          workflows               

  Authoritative           Relational database     Direction selected;
  structured data                                 service/schema not yet
                                                  selected

  Original files          Private object storage  Direction selected;
                                                  service not yet
                                                  selected

  Search/RAG index        Separate rebuildable    Planned; service not
                          index                   yet selected

  Model access            Provider adapter when   Planned
                          useful                  

  AI extraction           Schema-constrained      Initial design
                          candidates plus         
                          validation and review   

  Warranty determination  Deterministic rules     Initial design
                          plus source evidence    

  Multi-agent design      Specialized nodes only  Initial design
                          for justified workflows 

  Background processing   Add when                Open
                          duration/reliability    
                          needs justify it        

  Multi-tenancy           Explicit ownership and  Must resolve
                          authorization model     

  Notifications           Channels, preferences,  Open
                          scheduling, delivery    
                          guarantees              

  Service-center data     Trusted sources,        Open
                          verification, location, 
                          freshness               

  Retention and deletion  Establish before        Open
                          production use          

  Regulatory requirements Determine applicable    Open
                          jurisdictions and       
                          obligations             

  Evaluation thresholds   Establish dataset and   Open
                          baseline first          
  -----------------------------------------------------------------------

## 22. Recommended implementation sequence

1.  Requirements and domain model.
2.  Configuration and application structure.
3.  Persistence schema, migrations, repositories, and ownership
    constraints.
4.  Core APIs for properties, assets, warranties, service records, and
    documents.
5.  Secure document storage and metadata.
6.  Document extraction, validation, review, and confirmation.
7.  Warranty status, expiry views, repair history, and part warranties.
8.  Search and RAG: ingestion, indexing, authorization filters,
    retrieval, citations, evaluation.
9.  Prompt management: versioning, templates, schemas, regression cases.
10. Agent workflows for multi-step requests and approved tools.
11. Evaluation and governance for extraction, retrieval, answers,
    agents, security, and cost.
12. Operational maturity: alerting, recovery, scaling, backup/restore,
    retention, release gates.

Each stage includes implementation, tests, failure-path validation,
documentation, and CI/CD verification. Avoid implementing every future
component in one large refactor.

## 23. Definition of success

A user should be able to: - Find an asset and its invoice quickly. - See
recorded warranty details and supporting evidence. - Review service
history, replaced parts, and part warranties. - Upload a document and
safely confirm extracted data. - Ask questions answered from authorized,
relevant evidence. - Understand when evidence is insufficient. - Trust
that private property information is not exposed to another user. -
Inspect which sources and model/prompt version supported an AI workflow.

The engineering outcome is a maintainable application whose business
rules remain testable, whose AI behavior is evaluated, and whose
deployment and operation are repeatable.

## 24. Architecture status and change process

This document defines the **initial target architecture**. It is not
proof that every described feature exists today.

When an important decision changes, update this document and record the
decision in a short Architecture Decision Record (ADR) containing
context, alternatives, decision, consequences, and validation plan.

**Guiding rule:** Requirement → quality attribute → engineering problem
→ capability → options and trade-offs → decision → implementation →
validation.
