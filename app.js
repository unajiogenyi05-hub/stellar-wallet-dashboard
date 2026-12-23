/**
 * app.js — Orchestrator for Stellar Wallet Dashboard.
 *
 * Imports pure functions from src/ modules; this file contains only
 * DOM wiring, state, and event handlers.
 */

import {
  HORIZON_MAINNET,
  HORIZON_TESTNET,
  SOROBAN_RPC_TESTNET,
  SOROBAN_RPC_MAINNET,
  TX_PAGE_SIZE,
  fetchAccount,
  fetchTransactions,
  sorobanRpc,
} from './src/api.js';

import {
  renderNetworkBadge,
  renderAccount,
  renderBalances,
  renderTransactions,
  setTxCount,
} from './src/render.js';

import {
  decodeXdrEntry,
  decodeEvent,
} from './src/soroban.js';

import {
  isValidStellarAddress,
  isValidContractId,
  truncateMiddle,
} from './src/utils.js';

import {
  strKeyToBytes,
  buildContractInstanceKey,
} from './src/strkey.js';

import {
  fetchContractEventsLogic,
} from './src/events.js';

import {
  createLoadMoreSession,
  advanceLoadMoreSession,
} from './src/loadmore.js';

// ─── State ────────────────────────────────────────────────────────────────────

let currentAddress = '';
let horizonUrl = HORIZON_MAINNET;

/**
 * Per-search Load-More session. Frozen at search time so that toggling the
 * network checkbox after a search does not change the network used for
 * subsequent "Load More" requests or their explorer links.
 * @type {{ network: string, nextUrl: string|null } | null}
 */
let loadMoreSession = null;

// ─── DOM References ───────────────────────────────────────────────────────────

const addressInput    = document.getElementById('addressInput');
const searchBtn       = document.getElementById('searchBtn');
const errorMsg        = document.getElementById('errorMsg');
const resultsSection  = document.getElementById('resultsSection');
const emptyState      = document.getElementById('emptyState');
const loadMoreBtn     = document.getElementById('loadMoreBtn');
const copyBtn         = document.getElementById('copyBtn');
const contractInput      = document.getElementById('contractInput');
const contractSearchBtn  = document.getElementById('contractSearchBtn');
const contractErrorMsg   = document.getElementById('contractErrorMsg');
const contractResults    = document.getElementById('contractResults');
const contractIdDisplay  = document.getElementById('contractIdDisplay');
const contractNetwork    = document.getElementById('contractNetwork');
const contractEntryCount = document.getElementById('contractEntryCount');
const contractWasmHash   = document.getElementById('contractWasmHash');
const contractEntriesList = document.getElementById('contractEntriesList');
const contractEventsList  = document.getElementById('contractEventsList');
const contractEventsCount = document.getElementById('contractEventsCount');
const useTestnetToggle   = document.getElementById('useTestnet');
const horizonTestnetToggle = document.getElementById('horizonTestnet');

// ─── Error / Loading helpers ──────────────────────────────────────────────────

function showError(message) {
  errorMsg.textContent = message;
  errorMsg.classList.remove('hidden');
}

function clearError() {
  errorMsg.textContent = '';
  errorMsg.classList.add('hidden');
}

function setLoading(loading) {
  searchBtn.disabled = loading;
  searchBtn.querySelector('.btn-text').textContent = loading ? 'Loading\u2026' : 'Search';
}

function showContractError(msg) {
  contractErrorMsg.textContent = msg;
  contractErrorMsg.classList.remove('hidden');
}

function clearContractError() {
  contractErrorMsg.textContent = '';
  contractErrorMsg.classList.add('hidden');
}

// ─── Wallet Search ────────────────────────────────────────────────────────────

async function lookupWallet(address) {
  address = address.trim();
  clearError();

  if (!address) {
    showError('Please enter a Stellar public key.');
    return;
  }

  if (!isValidStellarAddress(address)) {
    showError('Invalid Stellar address. It should start with "G" and be 56 characters long.');
    return;
  }

  currentAddress = address;
  setLoading(true);
  resultsSection.classList.add('hidden');
  emptyState.classList.add('hidden');
  loadMoreBtn.classList.add('hidden');
  loadMoreSession = null;

  try {
    const [account, txPage] = await Promise.all([
      fetchAccount(address, horizonUrl),
      fetchTransactions(address, horizonUrl),
    ]);

    renderAccount(account);
    renderBalances(account.balances);
    renderNetworkBadge(horizonUrl === HORIZON_TESTNET ? 'Testnet' : 'Mainnet');

    const txs = txPage._embedded?.records ?? [];
    setTxCount(txs.length);
    const searchNetwork = horizonUrl === HORIZON_TESTNET ? 'testnet' : 'mainnet';
    renderTransactions(txs, false, searchNetwork);

    const nextHref = txPage._links?.next?.href;
    if (nextHref && txs.length === TX_PAGE_SIZE) {
      loadMoreSession = createLoadMoreSession(searchNetwork, nextHref);
      loadMoreBtn.classList.remove('hidden');
    }

    resultsSection.classList.remove('hidden');
  } catch (err) {
    showError(err.message || 'Something went wrong. Please try again.');
    emptyState.classList.remove('hidden');
  } finally {
    setLoading(false);
  }
}

async function loadMoreTransactions() {
  if (!loadMoreSession || !loadMoreSession.nextUrl) return;

  loadMoreBtn.disabled = true;
  loadMoreBtn.textContent = 'Loading\u2026';

  try {
    const txPage = await fetchTransactions(currentAddress, horizonUrl, loadMoreSession.nextUrl);
    const txs = txPage._embedded?.records ?? [];
    // Use the network frozen at search time, not the current checkbox state.
    renderTransactions(txs, true, loadMoreSession.network);

    const nextHref = txPage._links?.next?.href;
    if (nextHref && txs.length === TX_PAGE_SIZE) {
      loadMoreSession = advanceLoadMoreSession(loadMoreSession, nextHref);
      loadMoreBtn.textContent = 'Load More';
      loadMoreBtn.disabled = false;
    } else {
      loadMoreSession = null;
      loadMoreBtn.classList.add('hidden');
    }
  } catch (err) {
    loadMoreBtn.textContent = 'Load More';
    loadMoreBtn.disabled = false;
    showError('Failed to load more transactions.');
  }
}

// ─── Soroban Contract Inspector ───────────────────────────────────────────────

async function inspectContract() {
  const id = contractInput.value.trim();
  clearContractError();
  contractResults.classList.add('hidden');

  if (!id) { showContractError('Please enter a contract ID.'); return; }
  if (!isValidContractId(id)) {
    showContractError('Invalid contract ID. It should start with "C" and be 56 characters long.');
    return;
  }

  const isTestnet = useTestnetToggle.checked;
  const rpcUrl = isTestnet ? SOROBAN_RPC_TESTNET : SOROBAN_RPC_MAINNET;
  const networkLabel = isTestnet ? 'Testnet' : 'Mainnet';

  contractSearchBtn.disabled = true;
  contractSearchBtn.querySelector('.btn-text').textContent = 'Loading\u2026';

  try {
    const contractBytes = strKeyToBytes(id);
    if (!contractBytes) throw new Error('Invalid contract ID (strkey decode failed).');
    const instanceKeyXdr = buildContractInstanceKey(contractBytes);
    const result = await sorobanRpc(rpcUrl, 'getLedgerEntries', { keys: [instanceKeyXdr] });
    const entries = result.entries || [];

    contractIdDisplay.textContent = id;
    contractNetwork.textContent = networkLabel;
    contractEntryCount.textContent = entries.length;

    let globalWasmHash = null;
    const decoded = entries.map((entry, i) => {
      const xdr = entry.xdr || '';
      const { decoded: decodedVal, wasmHash } = decodeXdrEntry(xdr, i === 0 ? 'instance' : 'data');
      if (wasmHash && !globalWasmHash) globalWasmHash = wasmHash;
      return {
        index: i + 1,
        decodedVal,
        lastModifiedLedger: entry.lastModifiedLedgerSeq || '\u2014',
        rawXdr: xdr,
      };
    });

    if (globalWasmHash) {
      contractWasmHash.textContent = `${globalWasmHash.slice(0, 32)}\u2026`;
    } else if (entries.length === 0) {
      contractWasmHash.textContent = 'No entries found';
    } else {
      // decodeXdrEntry sets wasmHash = null for stellar_asset contracts (no wasm)
      // and also when the SDK failed to load. Distinguish the two cases.
      const { isStellarAsset } = decodeXdrEntry(
        entries[0]?.xdr || '', 'instance'
      );
      if (isStellarAsset) {
        contractWasmHash.textContent = 'Built-in Stellar asset contract (no wasm)';
      } else {
        contractWasmHash.textContent = '(SDK not loaded — XDR decode unavailable)';
      }
    }

    contractEntriesList.innerHTML = '';
    if (decoded.length === 0) {
      const p = document.createElement('p');
      p.style.cssText = 'color:var(--color-text-muted);font-size:0.875rem;';
      p.textContent = 'No ledger entries found for this contract.';
      contractEntriesList.appendChild(p);
    } else {
      decoded.forEach((e) => {
        const item = document.createElement('div');
        item.className = 'entry-item';

        const header = document.createElement('div');
        header.className = 'entry-header';

        const keySpan = document.createElement('span');
        keySpan.className = 'entry-key';
        keySpan.textContent = `Entry ${e.index}`;

        const ledgerSpan = document.createElement('span');
        ledgerSpan.className = 'entry-ledger';
        ledgerSpan.textContent = `Last modified: ledger #${
          typeof e.lastModifiedLedger === 'number'
            ? e.lastModifiedLedger.toLocaleString()
            : e.lastModifiedLedger
        }`;

        header.appendChild(keySpan);
        header.appendChild(ledgerSpan);

        const decodedDiv = document.createElement('div');
        decodedDiv.className = 'entry-decoded';
        decodedDiv.textContent = e.decodedVal;  // textContent — no XSS risk

        const details = document.createElement('details');
        details.className = 'entry-raw-details';
        const summary = document.createElement('summary');
        summary.textContent = 'Raw XDR';
        const xdrDiv = document.createElement('div');
        xdrDiv.className = 'entry-xdr';
        xdrDiv.title = e.rawXdr;
        xdrDiv.textContent = truncateMiddle(e.rawXdr, 40, 40);

        details.appendChild(summary);
        details.appendChild(xdrDiv);

        item.appendChild(header);
        item.appendChild(decodedDiv);
        item.appendChild(details);
        contractEntriesList.appendChild(item);
      });
    }

    contractResults.classList.remove('hidden');

    // 4b: Fetch and render recent events
    fetchContractEvents(id, rpcUrl, isTestnet);
  } catch (err) {
    showContractError(err.message || 'Failed to fetch contract data.');
  } finally {
    contractSearchBtn.disabled = false;
    contractSearchBtn.querySelector('.btn-text').textContent = 'Inspect';
  }
}

// ─── Contract Events (4b) ─────────────────────────────────────────────────────

/**
 * Fetch recent contract events and render the newest 10 in the events panel.
 * Delegates the fetch/retry algorithm to src/events.js#fetchContractEventsLogic.
 * Runs after ledger entries are shown; errors are non-fatal.
 * @param {string} contractId
 * @param {string} rpcUrl
 * @param {boolean} isTestnet
 */
async function fetchContractEvents(contractId, rpcUrl, isTestnet) {
  contractEventsCount.textContent = '';
  contractEventsList.innerHTML = '';

  const explorerBase = isTestnet
    ? 'https://stellar.expert/explorer/testnet'
    : 'https://stellar.expert/explorer/public';

  try {
    const { events } = await fetchContractEventsLogic(contractId, sorobanRpc, rpcUrl);
    renderEvents({ events }, explorerBase);
  } catch (err) {
    const p = document.createElement('p');
    p.style.cssText = 'color:var(--color-text-muted);font-size:0.875rem;';
    // Show the real RPC error message, not a generic one.
    p.textContent = err.message || 'Could not load events for this contract.';
    contractEventsList.appendChild(p);
  }
}

/**
 * Render events (already newest-first, already capped at 10) into the
 * events panel.  The ordering and capping is done by fetchContractEventsLogic
 * in src/events.js; this function only handles DOM output.
 * @param {object} result - object with an `events` array
 * @param {string} explorerBase
 */
function renderEvents(result, explorerBase) {
  // events are already reversed (newest-first) and capped by fetchContractEventsLogic
  const events = (result && result.events) || [];

  contractEventsCount.textContent = `${events.length} shown`;

  if (events.length === 0) {
    const p = document.createElement('p');
    p.style.cssText = 'color:var(--color-text-muted);font-size:0.875rem;';
    p.textContent = 'No events in the last ~24 hours.';
    contractEventsList.appendChild(p);
    return;
  }

  events.forEach((ev) => {
    const { topic, value, type } = decodeEvent(ev);

    const item = document.createElement('div');
    item.className = 'event-item';

    const meta = document.createElement('div');
    meta.className = 'event-meta';

    const typeSpan = document.createElement('span');
    typeSpan.className = 'tx-tag';
    typeSpan.textContent = type;

    if (ev.ledger) {
      const explorerLink = document.createElement('a');
      explorerLink.href = `${explorerBase}/ledger/${encodeURIComponent(ev.ledger)}`;
      explorerLink.target = '_blank';
      explorerLink.rel = 'noopener';
      explorerLink.textContent = `ledger ${ev.ledger}`;
      meta.appendChild(typeSpan);
      meta.appendChild(explorerLink);
    } else {
      meta.appendChild(typeSpan);
    }
    item.appendChild(meta);

    const topicDiv = document.createElement('div');
    topicDiv.className = 'event-topic';
    const topicLabel = document.createElement('strong');
    topicLabel.textContent = 'Topic: ';
    const topicText = document.createElement('span');
    topicText.innerHTML = topic; // already escaped by decodeEvent
    topicDiv.appendChild(topicLabel);
    topicDiv.appendChild(topicText);
    item.appendChild(topicDiv);

    if (value) {
      const valueDiv = document.createElement('div');
      valueDiv.className = 'event-value';
      const valueLabel = document.createElement('strong');
      valueLabel.textContent = 'Value: ';
      const valueText = document.createElement('span');
      valueText.innerHTML = value; // already escaped by decodeEvent
      valueDiv.appendChild(valueLabel);
      valueDiv.appendChild(valueText);
      item.appendChild(valueDiv);
    }

    contractEventsList.appendChild(item);
  });
}

// ─── Event Listeners ──────────────────────────────────────────────────────────

searchBtn.addEventListener('click', () => lookupWallet(addressInput.value));

addressInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') lookupWallet(addressInput.value);
});

loadMoreBtn.addEventListener('click', loadMoreTransactions);

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(currentAddress);
    copyBtn.textContent = '\u2705';
    setTimeout(() => { copyBtn.textContent = '\uD83D\uDCCB'; }, 1500);
  } catch {
    copyBtn.textContent = '\u274C';
    setTimeout(() => { copyBtn.textContent = '\uD83D\uDCCB'; }, 1500);
  }
});

document.querySelectorAll('.example-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const addr = btn.dataset.address;
    addressInput.value = addr;
    lookupWallet(addr);
  });
});

contractSearchBtn.addEventListener('click', inspectContract);
contractInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') inspectContract();
});

// 4a: Horizon network selector
horizonTestnetToggle.addEventListener('change', () => {
  horizonUrl = horizonTestnetToggle.checked ? HORIZON_TESTNET : HORIZON_MAINNET;
});
