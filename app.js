/**
 * LaptopCare - Intelligent Laptop Troubleshooting Assistant
 * Knowledge Engineering Expert System
 *
 * This file implements:
 * 1. Working Memory (Fact Base)
 * 2. Generic Forward-Chaining Inference Engine
 * 3. Rule Matching and Conflict Resolution (Rule Specificity)
 * 4. Explanation Facility Generator
 * 5. Interactive UI Controller
 *
 * Separation of Concerns:
 * - Domain Knowledge is loaded dynamically from /knowledge/rules.json
 * - Application reasoning logic is completely generic and problem-agnostic.
 */

// =============================================================================
// GLOBAL APPLICATION STATE (Working Memory & UI State)
// =============================================================================
const state = {
  knowledgeBase: null,        // Structured knowledge loaded from rules.json
  currentProblem: null,       // Active problem object (e.g. fingerprint, touchpad)
  currentQuestions: [],       // Ordered list of question objects for active problem
  currentQuestionIndex: 0,    // Current question pointer
  userAnswers: [],            // History of answers: { questionId, answer: 'yes'|'no', fact: string }
  knownFacts: new Set(),      // Active Working Memory (Set of assertional facts)
  lastDiagnosisResult: null   // Cached result for copying / reviewing
};

// =============================================================================
// DOM ELEMENT REFERENCES
// =============================================================================
const DOM = {
  // Views
  viewHome: document.getElementById('view-home'),
  viewDiagnosis: document.getElementById('view-diagnosis'),
  viewResult: document.getElementById('view-result'),
  viewError: document.getElementById('view-error'),

  // Header / Status
  kbStatusDot: document.getElementById('kb-status-dot'),
  kbStatusText: document.getElementById('kb-status-text'),
  problemGrid: document.getElementById('problem-grid'),

  // Diagnosis View Elements
  activeProblemIcon: document.getElementById('active-problem-icon'),
  activeProblemTitleText: document.getElementById('active-problem-title-text'),
  questionStepIndicator: document.getElementById('question-step-indicator'),
  progressPercentIndicator: document.getElementById('progress-percent-indicator'),
  progressBarFill: document.getElementById('progress-bar-fill'),
  questionText: document.getElementById('question-text'),
  btnAnswerYes: document.getElementById('btn-answer-yes'),
  btnAnswerNo: document.getElementById('btn-answer-no'),
  btnPrevQuestion: document.getElementById('btn-prev-question'),
  btnRestartDiagnosis: document.getElementById('btn-restart-diagnosis'),
  btnBackToHome: document.getElementById('btn-back-to-home'),

  // Result View Elements
  resultStatusPill: document.getElementById('result-status-pill'),
  resultStatusPillText: document.getElementById('result-status-pill-text'),
  resultTimestamp: document.getElementById('result-timestamp'),
  resultTitle: document.getElementById('result-title'),
  resultSummaryText: document.getElementById('result-summary-text'),
  recommendationsList: document.getElementById('recommendations-list'),

  // Result Action Buttons
  btnTroubleshootAnother: document.getElementById('btn-troubleshoot-another'),
  btnRetakeDiagnosis: document.getElementById('btn-retake-diagnosis'),
  btnCopySummary: document.getElementById('btn-copy-summary'),

  // Error View Elements
  errorMessage: document.getElementById('error-message'),
  btnRetryLoad: document.getElementById('btn-retry-load')
};

// =============================================================================
// INITIALIZATION & KNOWLEDGE BASE LOADER
// =============================================================================

/**
 * Main application entry point.
 */
async function init() {
  bindEventListeners();
  await loadKnowledgeBase();
}

/**
 * Fetches and parses the JSON knowledge base from the knowledge/ directory.
 * Uses fallback relative paths to support local Live Server, GitHub Pages, etc.
 */
async function loadKnowledgeBase() {
  updateKBStatus('loading', 'Loading Knowledge Base...');

  const possiblePaths = [
    './knowledge/rules.json',
    'knowledge/rules.json',
    '/knowledge/rules.json',
    '/public/knowledge/rules.json'
  ];

  let loadedData = null;
  let lastError = null;

  for (const path of possiblePaths) {
    try {
      const response = await fetch(path);
      if (response.ok) {
        loadedData = await response.json();
        console.log(`[LaptopCare] Successfully loaded knowledge base from: ${path}`);
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (loadedData && validateKnowledgeBase(loadedData)) {
    state.knowledgeBase = loadedData;
    const ruleCount = loadedData.rules ? loadedData.rules.length : 0;
    const problemCount = loadedData.problems ? loadedData.problems.length : 0;
    updateKBStatus('success', `Knowledge Base: Active (${ruleCount} Rules, ${problemCount} Topics)`);
    displayProblems();
    switchView('home');
  } else {
    console.error('[LaptopCare] Fatal error loading knowledge base:', lastError);
    updateKBStatus('error', 'Knowledge Base Load Error');
    DOM.errorMessage.textContent = 'Could not load the knowledge base file (rules.json). If you are running this locally, please open the project via a local web server (such as VS Code Live Server) to allow JSON fetch operations.';
    switchView('error');
  }
}

/**
 * Validates that the loaded knowledge base contains the expected schema.
 * @param {Object} kb - The parsed knowledge base object.
 * @returns {boolean} True if schema structure is valid.
 */
function validateKnowledgeBase(kb) {
  return (
    kb &&
    Array.isArray(kb.problems) &&
    Array.isArray(kb.questions) &&
    Array.isArray(kb.rules) &&
    typeof kb.conclusions === 'object'
  );
}

/**
 * Updates the visual status indicator in the top header.
 * @param {'loading'|'success'|'error'} status 
 * @param {string} message 
 */
function updateKBStatus(status, message) {
  if (DOM.kbStatusDot) {
    DOM.kbStatusDot.className = `status-dot ${status === 'loading' ? 'loading' : status === 'error' ? 'error' : ''}`;
  }
  if (DOM.kbStatusText) {
    DOM.kbStatusText.textContent = message;
  }
}

// =============================================================================
// UI VIEW NAVIGATION & PROBLEM DASHBOARD
// =============================================================================

/**
 * Switches the active screen view.
 * @param {'home'|'diagnosis'|'result'|'error'} viewName 
 */
function switchView(viewName) {
  DOM.viewHome.classList.toggle('active', viewName === 'home');
  DOM.viewDiagnosis.classList.toggle('active', viewName === 'diagnosis');
  DOM.viewResult.classList.toggle('active', viewName === 'result');
  DOM.viewError.classList.toggle('active', viewName === 'error');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Dynamically renders problem selection cards from the knowledge base.
 */
function displayProblems() {
  if (!state.knowledgeBase || !state.knowledgeBase.problems) return;

  DOM.problemGrid.innerHTML = '';

  state.knowledgeBase.problems.forEach((problem) => {
    const card = document.createElement('article');
    card.className = 'problem-card';
    card.id = `problem-card-${problem.id}`;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');

    card.innerHTML = `
      <div>
        <div class="problem-card-header">
          <div class="problem-card-icon" aria-hidden="true">${problem.icon || '🔧'}</div>
          <div>
            <h3 class="problem-card-title">${escapeHTML(problem.name)}</h3>
            <span style="font-size: 0.78rem; color: var(--text-muted); font-weight: 500;">Hardware &amp; Driver Diagnosis</span>
          </div>
        </div>
        <p class="problem-card-desc">${escapeHTML(problem.description)}</p>
      </div>
      <div class="problem-card-cta">
        <span>Start diagnosis</span>
        <span aria-hidden="true">→</span>
      </div>
    `;

    card.addEventListener('click', () => startDiagnosis(problem.id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startDiagnosis(problem.id);
      }
    });

    DOM.problemGrid.appendChild(card);
  });
}

// =============================================================================
// DIAGNOSIS WORKFLOW (Question Flow & Fact Acquisition)
// =============================================================================

/**
 * Initializes a diagnosis session for a selected problem.
 * @param {string} problemId 
 */
function startDiagnosis(problemId) {
  if (!state.knowledgeBase) return;

  const problem = state.knowledgeBase.problems.find(p => p.id === problemId);
  if (!problem) {
    console.error(`[LaptopCare] Problem not found: ${problemId}`);
    return;
  }

  // Obtain questions for this problem in specified order
  let questions = [];
  if (Array.isArray(problem.questionIds) && problem.questionIds.length > 0) {
    questions = problem.questionIds
      .map(qId => state.knowledgeBase.questions.find(q => q.id === qId))
      .filter(Boolean);
  } else {
    // Fallback: match by problem property
    questions = state.knowledgeBase.questions.filter(q => q.problem === problemId);
  }

  if (questions.length === 0) {
    alert('No diagnostic questions configured for this topic in rules.json.');
    return;
  }

  // Reset diagnosis working memory
  state.currentProblem = problem;
  state.currentQuestions = questions;
  state.currentQuestionIndex = 0;
  state.userAnswers = [];
  state.knownFacts = new Set(); // Reset facts in working memory

  // Update header text
  DOM.activeProblemIcon.textContent = problem.icon || '🔧';
  DOM.activeProblemTitleText.textContent = problem.name;

  showQuestion(0);
  switchView('diagnosis');
}

/**
 * Renders the question at the specified index.
 * @param {number} index 
 */
function showQuestion(index) {
  if (index < 0 || index >= state.currentQuestions.length) return;

  state.currentQuestionIndex = index;
  const question = state.currentQuestions[index];
  const totalQuestions = state.currentQuestions.length;
  const currentStep = index + 1;
  const percentComplete = Math.round(((currentStep - 1) / totalQuestions) * 100);

  // Update Progress Indicators
  DOM.questionStepIndicator.textContent = `Question ${currentStep} of ${totalQuestions}`;
  DOM.progressPercentIndicator.textContent = `${percentComplete}% Completed`;
  DOM.progressBarFill.style.width = `${Math.max(10, percentComplete)}%`;

  // Update Question Content
  DOM.questionText.textContent = question.text;

  // Manage Previous Button state
  DOM.btnPrevQuestion.disabled = index === 0;
}

/**
 * Records the user's answer (YES or NO) to the active question,
 * asserts the corresponding domain fact into working memory,
 * and either proceeds to the next question or executes inference.
 * @param {boolean} isYes 
 */
function recordAnswer(isYes) {
  const currentQ = state.currentQuestions[state.currentQuestionIndex];
  if (!currentQ) return;

  const answerKey = isYes ? 'yes' : 'no';
  const assertedFact = isYes ? currentQ.yesFact : currentQ.noFact;

  // Store in user answer history
  state.userAnswers[state.currentQuestionIndex] = {
    questionId: currentQ.id,
    questionText: currentQ.text,
    answer: answerKey,
    fact: assertedFact
  };

  // Rebuild Working Memory (knownFacts Set) from all confirmed answers up to this index
  rebuildFactsFromHistory();

  // Progress to next question or run inference
  const nextIndex = state.currentQuestionIndex + 1;
  if (nextIndex < state.currentQuestions.length) {
    showQuestion(nextIndex);
  } else {
    // All questions answered: finalize progress bar & execute inference engine
    DOM.progressBarFill.style.width = '100%';
    DOM.progressPercentIndicator.textContent = '100% Completed';
    executeDiagnosis();
  }
}

/**
 * Returns to the previous question and adjusts working memory.
 */
function prevQuestion() {
  if (state.currentQuestionIndex > 0) {
    showQuestion(state.currentQuestionIndex - 1);
  }
}

/**
 * Rebuilds the working memory `knownFacts` set based on current answers history.
 */
function rebuildFactsFromHistory() {
  state.knownFacts.clear();
  state.userAnswers.forEach((entry) => {
    if (entry && entry.fact) {
      state.knownFacts.add(entry.fact);
    }
  });
}

// =============================================================================
// KNOWLEDGE ENGINEERING INFERENCE ENGINE (Forward Chaining)
// =============================================================================

/**
 * Executes forward-chaining inference over the knowledge base.
 *
 * Key Knowledge Engineering Principles implemented here:
 * 1. Working Memory matching: Compares facts in state.knownFacts with rule conditions.
 * 2. Generic Rule Evaluation: Checks if every antecedent condition is satisfied.
 * 3. Conflict Resolution Strategy: Uses Rule Specificity (rules with more matching
 *    conditions take precedence) to pick the most accurate diagnosis.
 * 4. Separation of Knowledge & Logic: Operates generically on any rules in rules.json.
 *
 * @param {string} problemId - Current problem domain.
 * @param {Set<string>} facts - Active working memory facts.
 * @returns {Object} Inference result object { matchedRule, otherMatches, allCandidateRules }
 */
function runInference(problemId, facts) {
  const allRules = state.knowledgeBase.rules || [];

  // Filter rules relevant to the active problem domain
  const candidateRules = allRules.filter(rule => rule.problem === problemId);

  const matchedRules = [];
  const evaluatedRules = [];

  for (const rule of candidateRules) {
    const totalConditions = rule.conditions.length;
    const satisfiedConditions = rule.conditions.filter(cond => facts.has(cond));
    const isFullySatisfied = totalConditions > 0 && satisfiedConditions.length === totalConditions;

    const evaluationRecord = {
      rule,
      totalConditions,
      satisfiedCount: satisfiedConditions.length,
      satisfiedConditions,
      missingConditions: rule.conditions.filter(cond => !facts.has(cond)),
      isMatch: isFullySatisfied
    };

    evaluatedRules.push(evaluationRecord);

    if (isFullySatisfied) {
      matchedRules.push(evaluationRecord);
    }
  }

  // Conflict Resolution: Sort fully matched rules by Specificity (descending)
  matchedRules.sort((a, b) => b.totalConditions - a.totalConditions);

  const primaryMatch = matchedRules.length > 0 ? matchedRules[0] : null;
  const otherMatches = matchedRules.length > 1 ? matchedRules.slice(1) : [];

  return {
    matchedRuleRecord: primaryMatch,
    otherMatches,
    evaluatedRules
  };
}

/**
 * Wrapper that triggers inference and transitions the UI to the Results screen.
 */
function executeDiagnosis() {
  const inferenceResult = runInference(state.currentProblem.id, state.knownFacts);
  displayResult(inferenceResult);
  switchView('result');
}

// =============================================================================
// RESULT PRESENTATION & EXPLANATION FACILITY
// =============================================================================

/**
 * Renders the diagnosis conclusions, recommendations, and explanation trace.
 * @param {Object} inferenceResult - The output from runInference()
 */
function displayResult(inferenceResult) {
  const { matchedRuleRecord, otherMatches } = inferenceResult;

  if (matchedRuleRecord) {
    const rule = matchedRuleRecord.rule;
    const conclusionId = rule.conclusion;
    const conclusionData = (state.knowledgeBase.conclusions && state.knowledgeBase.conclusions[conclusionId]) || null;

    renderSuccessDiagnosis(rule, conclusionData, matchedRuleRecord, otherMatches);
  } else {
    renderFallbackDiagnosis(inferenceResult);
  }
}

/**
 * Renders a successful rule-fired conclusion.
 */
function renderSuccessDiagnosis(rule, conclusionData, matchedRecord, otherMatches) {
  const title = conclusionData ? conclusionData.title : `Diagnosed: ${rule.title || rule.id}`;
  const summary = conclusionData ? conclusionData.explanation : 'The inference engine found a matching rule based on your responses.';
  const statusType = (conclusionData && conclusionData.statusType) || 'warning';

  // Configure Status Pill
  DOM.resultStatusPill.className = `result-status-pill ${statusType}`;
  DOM.resultStatusPillText.textContent = 'Diagnosis Complete';
  DOM.resultTitle.textContent = title;
  DOM.resultSummaryText.textContent = summary;

  // Render Recommended Actions
  DOM.recommendationsList.innerHTML = '';
  const recommendations = (conclusionData && Array.isArray(conclusionData.recommendations))
    ? conclusionData.recommendations
    : [
        'Open Windows Device Manager and check for device conflicts.',
        'Download and install the official manufacturer driver.',
        'Restart your laptop.'
      ];

  recommendations.forEach((stepText, index) => {
    const li = document.createElement('li');
    li.className = 'recommendation-item';
    li.innerHTML = `
      <div class="recommendation-step-num">${index + 1}</div>
      <div>${escapeHTML(stepText)}</div>
    `;
    DOM.recommendationsList.appendChild(li);
  });

  // Cache for copy feature
  state.lastDiagnosisResult = {
    problemName: state.currentProblem.name,
    title,
    summary,
    recommendations
  };
}

/**
 * Renders a fallback outcome when no specific rule in the KB fired.
 */
function renderFallbackDiagnosis(inferenceResult) {
  DOM.resultStatusPill.className = 'result-status-pill info';
  DOM.resultStatusPillText.textContent = 'Indeterminate Diagnosis';
  DOM.resultTitle.textContent = 'No Definite Rule Match Found';
  DOM.resultSummaryText.textContent =
    'Based on the provided responses, the current knowledge base does not contain a rule that matches all conditions simultaneously. This may occur if the symptoms represent an uncommon combination or a transient glitch.';

  DOM.recommendationsList.innerHTML = `
    <li class="recommendation-item">
      <div class="recommendation-step-num">1</div>
      <div>Perform a clean system restart to reset temporary Windows device handles.</div>
    </li>
    <li class="recommendation-item">
      <div class="recommendation-step-num">2</div>
      <div>Open Windows Settings &gt; Windows Update and verify all pending updates are installed.</div>
    </li>
    <li class="recommendation-item">
      <div class="recommendation-step-num">3</div>
      <div>Run the built-in OEM hardware diagnostic tool (e.g. Dell SupportAssist, Lenovo Vantage, HP Support Assistant).</div>
    </li>
  `;

  state.lastDiagnosisResult = {
    problemName: state.currentProblem.name,
    title: 'No Definite Rule Match Found',
    summary: DOM.resultSummaryText.textContent,
    recommendations: ['Restart laptop', 'Check Windows Update', 'Run OEM Hardware Diagnostics']
  };
}

// =============================================================================
// EVENT LISTENERS & USER ACTIONS
// =============================================================================

function bindEventListeners() {
  // Navigation & Answers
  DOM.btnAnswerYes.addEventListener('click', () => recordAnswer(true));
  DOM.btnAnswerNo.addEventListener('click', () => recordAnswer(false));
  DOM.btnPrevQuestion.addEventListener('click', prevQuestion);
  DOM.btnBackToHome.addEventListener('click', () => switchView('home'));
  DOM.btnRestartDiagnosis.addEventListener('click', () => {
    if (state.currentProblem) startDiagnosis(state.currentProblem.id);
  });

  // Result Actions
  DOM.btnTroubleshootAnother.addEventListener('click', () => switchView('home'));
  DOM.btnRetakeDiagnosis.addEventListener('click', () => {
    if (state.currentProblem) startDiagnosis(state.currentProblem.id);
  });

  DOM.btnCopySummary.addEventListener('click', handleCopyDiagnosis);
  DOM.btnRetryLoad.addEventListener('click', loadKnowledgeBase);

  // Keyboard accessibility for Yes/No shortcuts
  document.addEventListener('keydown', (e) => {
    if (DOM.viewDiagnosis.classList.contains('active')) {
      if (e.key === 'y' || e.key === 'Y') {
        recordAnswer(true);
      } else if (e.key === 'n' || e.key === 'N') {
        recordAnswer(false);
      }
    }
  });
}

/**
 * Copies a formatted troubleshooting report to the user's clipboard.
 */
async function handleCopyDiagnosis() {
  if (!state.lastDiagnosisResult) return;

  const res = state.lastDiagnosisResult;
  const report = [
    `========================================`,
    `Laptop Troubleshooting Diagnosis`,
    `========================================`,
    `Topic: ${res.problemName}`,
    `Conclusion: ${res.title}`,
    ``,
    `Summary:`,
    `${res.summary}`,
    ``,
    `Recommended Actions:`,
    ...res.recommendations.map((rec, i) => `${i + 1}. ${rec}`),
    `========================================`
  ].join('\n');

  try {
    await navigator.clipboard.writeText(report);
    const originalText = DOM.btnCopySummary.innerHTML;
    DOM.btnCopySummary.innerHTML = '<span>✓</span> Copied to Clipboard!';
    setTimeout(() => {
      DOM.btnCopySummary.innerHTML = originalText;
    }, 2000);
  } catch (err) {
    console.warn('[LaptopCare] Clipboard API unavailable, fallback alert', err);
    alert('Diagnosis Summary:\n\n' + report);
  }
}

/**
 * Basic HTML escaping utility to prevent XSS.
 * @param {string} str 
 * @returns {string}
 */
function escapeHTML(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Start application when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
