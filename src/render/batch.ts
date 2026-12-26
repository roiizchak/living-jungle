/** three.js makes one encoder and one submit per pass. The browser frees those objects in big lots, which can stall
 *  the GPU process for 20-30 ms. Between `begin` and `end` all passes go into one encoder and one submit.
 *  Safe because no buffer is written twice with different content within a frame (check: tools/writes.mjs). */
export function frameBatch(device: GPUDevice) {
  const queue = device.queue, make = device.createCommandEncoder.bind(device), send = queue.submit.bind(queue), done = {} as GPUCommandBuffer; let enc: GPUCommandEncoder | null = null, open = false;
  const pass = (kind: 'beginRenderPass' | 'beginComputePass') => { const e = enc as any, f = e[kind].bind(e); e[kind] = (d: any) => { const p = f(d), end = p.end.bind(p); open = true; p.end = () => { open = false; end(); }; return p; }; };
  return {
    begin() {
      enc = make({ label: 'frame' }); pass('beginRenderPass'); pass('beginComputePass'); enc.finish = () => done;
      // Work asked for while a pass is open (an upload with mipmaps, say) still gets its own encoder.
      device.createCommandEncoder = (d) => (open || !enc ? make(d) : enc);
      queue.submit = (l) => { const r = [...l].filter((c) => c !== done); if (r.length) send(r); return undefined; };
    },
    end() { const e = enc!; enc = null; open = false; delete (device as any).createCommandEncoder; delete (queue as any).submit; send([GPUCommandEncoder.prototype.finish.call(e)]); },
  };
}
