// リリースの zip を展開する(無圧縮と deflate のみ)。戻り値は manifest.json のある階層を基準にした Map。
globalThis.VODIN_UNZIP = async (buffer) => {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('bad zip');
  const files = new Map();
  let p = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip');
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true), length = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    if (name.endsWith('/')) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    let data = bytes.slice(start, start + size);
    if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else if (method !== 0) throw new Error('unsupported zip');
    if (data.length !== length) throw new Error('bad zip');
    files.set(name, data);
  }
  const root = [...files.keys()].filter((k) => k.endsWith('manifest.json')).sort((a, b) => a.length - b.length)[0];
  if (root == null) throw new Error('manifest.json not found');
  const prefix = root.slice(0, -'manifest.json'.length), out = new Map();
  for (const [name, data] of files) {
    if (!name.startsWith(prefix)) continue;
    const path = name.slice(prefix.length);
    if (path.split('/').some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) throw new Error('unsafe path');
    out.set(path, data);
  }
  return out;
};
