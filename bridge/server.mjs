// Plus One — local bridge to Swiggy Instamart MCP (mcp.swiggy.com/im)
// Runs on http://localhost:8787. The prototype calls:
//   GET /api/status         -> { connected, address, tools }
//   GET /api/search?q=chips -> { products:[{id,name,qty,price,mrp,img}] }
//   GET /api/tools          -> raw tool list (for exploring)
//   GET /login              -> starts Swiggy OAuth (phone + OTP in the browser)
// Localhost development only. Nothing here places orders.

import http from 'node:http';
import fs from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';

const PORT = +(process.env.PORT || 8787);
const SERVER_URL = new URL(process.env.SWIGGY_IM_URL || 'https://mcp.swiggy.com/im');
const REDIRECT = `http://localhost:${PORT}/callback`;
const STORE = new URL('./.swiggy-auth.json', import.meta.url);

// ---------- token storage (local file, git-ignored) ----------
let store = {};
try { store = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch {}
const persist = () => fs.writeFileSync(STORE, JSON.stringify(store, null, 2));

let pendingAuthUrl = null;
const provider = {
  get redirectUrl() { return REDIRECT; },
  get clientMetadata() {
    return {
      client_name: 'Plus One (local prototype)',
      redirect_uris: [REDIRECT],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: 'mcp:tools mcp:resources mcp:prompts',
    };
  },
  clientInformation: () => store.client,
  saveClientInformation: (c) => { store.client = c; persist(); },
  tokens: () => store.tokens,
  saveTokens: (t) => { store.tokens = t; persist(); },
  redirectToAuthorization: (url) => { pendingAuthUrl = url.toString(); console.log('\nSign in to Swiggy here:\n' + pendingAuthUrl + '\n'); },
  saveCodeVerifier: (v) => { store.verifier = v; persist(); },
  codeVerifier: () => store.verifier,
  invalidateCredentials: (scope) => {
    if (scope === 'all' || scope === 'tokens') delete store.tokens;
    if (scope === 'all' || scope === 'client') delete store.client;
    if (scope === 'all' || scope === 'verifier') delete store.verifier;
    persist();
  },
};

// ---------- MCP client ----------
let client = null, transport = null, tools = [], addressId = null, addressLabel = null;

async function connect() {
  transport = new StreamableHTTPClientTransport(SERVER_URL, { authProvider: provider });
  const c = new Client({ name: 'plus-one-bridge', version: '0.1.0' });
  try {
    await c.connect(transport);
  } catch (e) {
    if (e instanceof UnauthorizedError) { client = null; return false; }
    throw e;
  }
  client = c;
  tools = (await client.listTools()).tools;
  console.log('Connected. Instamart tools:', tools.map(t => t.name).join(', '));
  await loadAddress();
  return true;
}

function data(result) {
  // Swiggy returns structured data in structuredContent; content[] is a text summary.
  if (result?.structuredContent) return result.structuredContent.data ?? result.structuredContent;
  const txt = result?.content?.find?.(c => c.type === 'text')?.text;
  try { return JSON.parse(txt); } catch { return txt; }
}

async function loadAddress() {
  const r = data(await client.callTool({ name: 'get_addresses', arguments: {} }));
  const list = findArray(r, o => o && (o.id || o.addressId));
  const pick = process.env.ADDRESS_HINT
    ? list.find(a => JSON.stringify(a).toLowerCase().includes(process.env.ADDRESS_HINT.toLowerCase()))
    : null;
  const a = pick || list[0];
  if (a) { addressId = a.id || a.addressId; addressLabel = a.annotation || a.tag || a.label || a.addressLine || String(addressId); }
  console.log('Using address:', addressLabel || '(none found)');
}

// Find the first array of objects that match a predicate, anywhere in a JSON tree.
function findArray(node, pred, depth = 0) {
  if (!node || depth > 6) return [];
  if (Array.isArray(node)) {
    if (node.length && node.every(x => typeof x === 'object') && node.some(pred)) return node;
    for (const x of node) { const f = findArray(x, pred, depth + 1); if (f.length) return f; }
    return [];
  }
  if (typeof node === 'object') for (const v of Object.values(node)) { const f = findArray(v, pred, depth + 1); if (f.length) return f; }
  return [];
}

const num = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return v > 5000 ? v / 100 : v;           // some APIs send paise
  if (typeof v === 'object') return num(v.offerPrice ?? v.offer_price ?? v.value ?? v.price ?? v.amount);
  const n = parseFloat(String(v).replace(/[^\d.]/g, '')); return isNaN(n) ? null : n;
};

function normalise(raw) {
  const items = findArray(raw, o => o && (o.name || o.displayName || o.display_name || o.productName));
  return items.slice(0, 30).map((o, i) => {
    const v = (Array.isArray(o.variations) && o.variations[0]) || (Array.isArray(o.variants) && o.variants[0]) || o;
    const price = num(v.offerPrice ?? v.offer_price ?? v.sellingPrice ?? v.price ?? o.price) ?? 0;
    const mrp = num(v.mrp ?? v.price?.mrp ?? v.storePrice ?? o.mrp) ?? price;
    return {
      id: 'live-' + (v.spinId || v.spin_id || v.id || o.productId || o.id || i),
      name: o.displayName || o.display_name || o.name || o.productName,
      qty: v.quantityDescription || v.quantity || v.weight || v.packSize || '',
      price, mrp,
      img: v.imageUrl || v.image || (Array.isArray(v.images) && v.images[0]) || o.image || null,
    };
  }).filter(p => p.name && p.price > 0);
}

async function search(q) {
  const tool = tools.find(t => t.name === 'search_products') || tools.find(t => /search/i.test(t.name));
  if (!tool) throw new Error('No search tool on Instamart server');
  const props = tool.inputSchema?.properties || {};
  const args = {};
  for (const k of Object.keys(props)) {
    if (/address/i.test(k)) args[k] = addressId;
    else if (/query|search|term|keyword/i.test(k)) args[k] = q;
  }
  if (!Object.keys(args).length) Object.assign(args, { addressId, query: q });
  const r = await client.callTool({ name: tool.name, arguments: args });
  if (r.isError) throw new Error(JSON.stringify(r.content).slice(0, 300));
  return normalise(data(r));
}

// ---------- HTTP ----------
const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === '/login') {
      pendingAuthUrl = null;
      const ok = await connect();
      if (ok) return send(res, 200, '<p>Already signed in. You can close this tab.</p>', 'text/html');
      if (pendingAuthUrl) { res.writeHead(302, { Location: pendingAuthUrl }); return res.end(); }
      return send(res, 500, '<p>Could not start sign-in. Check the terminal.</p>', 'text/html');
    }
    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code) return send(res, 400, '<p>No code in callback.</p>', 'text/html');
      await transport.finishAuth(code);
      await connect();
      return send(res, 200, '<h3>Signed in to Swiggy.</h3><p>Go back to Plus One → Profile → Test connection.</p>', 'text/html');
    }
    if (url.pathname === '/api/status') {
      // only reconnect with saved tokens; never restart OAuth here (it would replace the pending code verifier)
      if (!client && store.tokens) { try { await connect(); } catch (e) { console.error(e.message); } }
      return send(res, 200, client
        ? { connected: true, address: addressLabel, tools: tools.map(t => t.name) }
        : { connected: false, message: `Not signed in. Open http://localhost:${PORT}/login` });
    }
    if (url.pathname === '/api/tools') {
      if (!client) return send(res, 401, { error: 'not signed in' });
      return send(res, 200, tools.map(t => ({ name: t.name, description: t.description, input: t.inputSchema })));
    }
    if (url.pathname === '/api/search') {
      if (!client) return send(res, 401, { error: 'not signed in' });
      const products = await search(url.searchParams.get('q') || 'snacks');
      return send(res, 200, { products });
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return send(res, 200, fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), 'text/html');
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
}).listen(PORT, () => {
  console.log(`Plus One bridge on http://localhost:${PORT}`);
  console.log(`Prototype:  http://localhost:${PORT}/`);
  console.log(`Sign in:    http://localhost:${PORT}/login`);
});
