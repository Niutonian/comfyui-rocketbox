// HTTP LAN origins have getRandomValues but may lack randomUUID.
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export type Graph = Record<string, { class_type: string; inputs: Record<string, any> }>;
export type ImageRef = { filename: string; subfolder?: string; type?: string };
type Hooks = {
  onProgress?: (value: number, max: number) => void;
  onPreview?: (blob: Blob) => void;
  onNode?: (node: string) => void;
};
export const viewUrl = (ref: ImageRef) =>
  '/view?' +
  new URLSearchParams({ filename: ref.filename, subfolder: ref.subfolder ?? '', type: ref.type ?? 'output' });

async function json(response: Response) {
  const body = await response.json();
  if (!response.ok) {
    const details = Object.values(body.node_errors ?? {}).flatMap((n: any) =>
      (n.errors ?? []).map((e: any) => e.details ?? e.message),
    );
    throw Error(details.join('; ') || body.error?.message || body.error || `ComfyUI returned ${response.status}`);
  }
  return body;
}

export async function parsePreview(data: ArrayBuffer): Promise<{ blob: Blob; prompt?: string; node?: string } | null> {
  if (data.byteLength < 8) return null;
  const header = new DataView(data),
    kind = header.getUint32(0);
  if (kind === 1) {
    const format = header.getUint32(4);
    return { blob: new Blob([data.slice(8)], { type: format === 2 ? 'image/png' : 'image/jpeg' }) };
  }
  if (kind === 4) {
    const length = header.getUint32(4);
    if (length > data.byteLength - 8) return null;
    try {
      const meta = JSON.parse(new TextDecoder().decode(data.slice(8, 8 + length)));
      return {
        blob: new Blob([data.slice(8 + length)], { type: meta.image_type ?? 'image/jpeg' }),
        prompt: meta.prompt_id,
        node: meta.node_id ?? meta.node,
      };
    } catch {
      return null;
    }
  }
  return null;
}

export class ComfyClient {
  readonly id = newId();
  private socket?: WebSocket;
  private active?: { id: string; hooks: Hooks; node: string; cancelled: boolean };
  private connecting?: Promise<void>;
  onConnection?: (online: boolean) => void;

  connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.connecting = new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?clientId=${encodeURIComponent(this.id)}`,
      );
      this.socket = socket;
      socket.binaryType = 'arraybuffer';
      const timeout = setTimeout(() => {
        socket.close();
        reject(Error('Could not connect to ComfyUI live previews.'));
      }, 12000);
      socket.onopen = () => {
        clearTimeout(timeout);
        socket.send(JSON.stringify({ type: 'feature_flags', data: { supports_preview_metadata: true } }));
        this.onConnection?.(true);
        resolve();
      };
      socket.onerror = () => {
        clearTimeout(timeout);
        reject(Error('ComfyUI WebSocket connection failed.'));
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        this.onConnection?.(false);
        reject(Error('ComfyUI WebSocket closed.'));
      };
      socket.onmessage = async (event) => {
        const job = this.active;
        if (!job || job.cancelled) return;
        if (typeof event.data === 'string') {
          let message;
          try {
            message = JSON.parse(event.data);
          } catch {
            return;
          }
          const data = message.data ?? {};
          if (data.prompt_id !== job.id) return;
          if (message.type === 'executing') {
            job.node = String(data.node ?? '');
            job.hooks.onNode?.(job.node);
          }
          if (message.type === 'progress' && String(data.node ?? job.node) === '7')
            job.hooks.onProgress?.(data.value, data.max);
          if (message.type === 'progress_state' && data.nodes?.['7']) {
            const state = data.nodes['7'];
            if (state.state === 'running') {
              job.node = '7';
              job.hooks.onProgress?.(state.value, state.max);
            }
          }
        } else if (event.data instanceof ArrayBuffer) {
          const frame = await parsePreview(event.data);
          if (this.active !== job || job.cancelled || !frame) return;
          if (frame.prompt && frame.prompt !== job.id) return;
          if (String(frame.node ?? job.node) !== '7') return;
          job.hooks.onPreview?.(frame.blob);
        }
      };
    }).finally(() => {
      this.connecting = undefined;
    });
    return this.connecting!;
  }

  async run(prompt: Graph, hooks: Hooks = {}, signal?: AbortSignal): Promise<Record<string, any>> {
    await this.connect();
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const result = await json(
      await fetch('/prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          client_id: this.id,
          extra_data: { preview_method: 'latent2rgb', comfy_usage_source: 'rocketbox-app' },
        }),
      }),
    );
    const job = { id: result.prompt_id as string, hooks, node: '', cancelled: false };
    this.active = job;
    const cancel = () => {
      job.cancelled = true;
      void this.cancelJob(job.id);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const start = Date.now();
    try {
      while (Date.now() - start < 45 * 60 * 1000) {
        if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
        const history = await json(await fetch(`/history/${encodeURIComponent(job.id)}`));
        const entry = history[job.id];
        if (entry) {
          const status = entry.status ?? {};
          if (status.status_str === 'error') {
            const failure = (status.messages ?? []).find(
              ([kind]: [string]) => kind === 'execution_error' || kind === 'execution_interrupted',
            );
            throw Error(failure?.[1]?.exception_message ?? 'Generation stopped or failed.');
          }
          if (status.completed !== false) return entry.outputs ?? {};
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      await this.cancelJob(job.id);
      throw Error('Generation timed out after 45 minutes.');
    } finally {
      signal?.removeEventListener('abort', cancel);
      if (this.active === job) this.active = undefined;
    }
  }

  private async cancelJob(id: string) {
    // Both requests are scoped to this app's prompt; other ComfyUI jobs keep running.
    await Promise.allSettled([
      fetch('/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delete: [id] }),
      }),
      fetch('/interrupt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt_id: id }),
      }),
    ]);
  }
  close() {
    this.socket?.close();
  }
}
