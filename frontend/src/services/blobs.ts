/**
 * Reading a Blob's contents on older engines.
 *
 * `Blob.text()` and `Blob.arrayBuffer()` arrived in Chromium 76. Television
 * browsers often trail that (the build targets ES2019 for this reason), so
 * both fall back to FileReader, which every engine we could meet supports.
 */

function viaFileReader<T>(read: (r: FileReader) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as T);
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    read(reader);
  });
}

export function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return viaFileReader<string>((r) => r.readAsText(blob));
}

export function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return viaFileReader<ArrayBuffer>((r) => r.readAsArrayBuffer(blob));
}
