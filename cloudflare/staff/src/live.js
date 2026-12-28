/* Live updates and "who is here", speaking the language of supabase-js channels. One room for the whole shop; it sleeps when nobody talks. */
import { person, verify } from './worker.js';

export class Live {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(req) {
    if (new URL(req.url).pathname === '/changes') { this.changes(await req.json()); return new Response('ok'); }
    if (req.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server); server.serializeAttachment({ topics: {} });
    return new Response(null, { status: 101, webSocket: client });
  }
  sockets() { return this.state.getWebSockets().map((ws) => [ws, ws.deserializeAttachment()]).filter(([, a]) => a); }
  send(ws, topic, event, payload, ref = null) { try { ws.send(JSON.stringify({ topic, event, payload, ref })); } catch { /* it left */ } }

  changes({ table, type, columns, rows }) {
    for (const [ws, a] of this.sockets()) if (a.uid) for (const [topic, t] of Object.entries(a.topics)) for (const row of rows) {
      if (table === 'notifications' && row.user_id !== a.uid) continue;
      const ids = t.pg.filter((c) => c.table === table && (c.event === '*' || c.event === type) && (!c.filter || match(c.filter, row))).map((c) => c.id);
      if (ids.length) this.send(ws, topic, 'postgres_changes', { ids, data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns, errors: null, ...(type !== 'DELETE' && { record: row }), ...(type !== 'INSERT' && { old_record: type === 'DELETE' ? row : {} }) } });
    }
  }
  others(topic, event, payload, not) { for (const [ws, a] of this.sockets()) if (ws !== not && a.uid && a.topics[topic]) this.send(ws, topic, event, payload); }
  async who(token) { const c = await verify(this.env, token), u = c && await person(this.env, c.sub); return u?.active ? u.id : null; }
  /** everyone in the channel, to someone who has just come in */
  roster(ws, topic) {
    const here = {};
    for (const [, b] of this.sockets()) { const t = b.topics[topic]; if (b.uid && t?.here) (here[t.key] ??= { metas: [] }).metas.push(t.here); }
    this.send(ws, topic, 'presence_state', here);
  }
  leave(ws, a, topic) {
    const t = a.topics[topic]; if (!t) return;
    delete a.topics[topic];
    if (t.here) this.others(topic, 'presence_diff', { joins: {}, leaves: { [t.key]: { metas: [t.here] } } }, ws);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 60000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (Array.isArray(m)) m = { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] };
    const { topic, event, payload = {}, ref } = m, a = ws.deserializeAttachment() ?? { topics: {} };
    const reply = (response = {}, status = 'ok') => this.send(ws, topic, 'phx_reply', { status, response }, ref);
    if (event === 'heartbeat') return reply();
    if (event === 'phx_join') {
      // supabase-js may join first and send its login a moment later: until then the channel is silent
      if (payload.access_token) a.uid = await this.who(payload.access_token);
      if (Object.keys(a.topics).length >= 12) return reply({ reason: 'too many channels' }, 'error');
      const cfg = payload.config ?? {}, pg = (cfg.postgres_changes ?? []).slice(0, 8).map((x, i) => ({ id: Date.now() % 1e8 * 10 + i, event: x.event, schema: 'public', table: x.table, ...(x.filter && { filter: String(x.filter).slice(0, 120) }) }));
      a.topics[topic] = { pg, key: String(cfg.presence?.key || crypto.randomUUID()).slice(0, 64), self: !!cfg.broadcast?.self };
      ws.serializeAttachment(a);
      reply({ postgres_changes: pg });
      if (a.uid) this.roster(ws, topic);
      return;
    }
    const t = a.topics[topic];
    if (event === 'access_token') {
      const was = a.uid; a.uid = await this.who(payload.access_token); ws.serializeAttachment(a);
      if (a.uid && !was) for (const [name, x] of Object.entries(a.topics)) { this.roster(ws, name); if (x.here) this.others(name, 'presence_diff', { joins: { [x.key]: { metas: [x.here] } }, leaves: {} }, ws); }
      return;
    }
    if (!t) return reply({ reason: 'unmatched topic' }, 'error');
    if (event === 'phx_leave') { this.leave(ws, a, topic); ws.serializeAttachment(a); return reply(); }
    if (event === 'broadcast' && !a.uid) return;
    if (event === 'broadcast') { this.others(topic, 'broadcast', payload, t.self ? null : ws); return ref ? reply() : undefined; }
    if (event === 'presence') {
      const was = t.here;
      t.here = payload.event === 'track' && JSON.stringify(payload.payload ?? {}).length < 700 ? { phx_ref: crypto.randomUUID().slice(0, 8), ...payload.payload } : undefined;
      ws.serializeAttachment(a);
      const diff = { joins: t.here ? { [t.key]: { metas: [t.here] } } : {}, leaves: was ? { [t.key]: { metas: [was] } } : {} };
      if (a.uid) this.others(topic, 'presence_diff', diff, null);
      return reply();
    }
  }
  webSocketClose(ws) { const a = ws.deserializeAttachment(); if (a) for (const topic of Object.keys(a.topics)) this.leave(ws, a, topic); ws.serializeAttachment(null); }
  webSocketError(ws) { this.webSocketClose(ws); }
}
const match = (f, row) => { const x = f.match(/^(\w+)=eq\.(.*)$/s); return !!x && String(row[x[1]]) === x[2]; };
