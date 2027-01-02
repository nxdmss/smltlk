export const maxSheetBytes = 8 * 1024 * 1024;
export const validSheetId = (id: string) => typeof id === "string" && /^[\w-]{15,120}$/.test(id);

export function googleSheetId(link: string) {
  let url: URL;
  const message = "Вставьте ссылку на Google Таблицу из адресной строки.";
  try { url = new URL(link.trim()); } catch { throw new Error(message); }
  const id = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/|$)/.exec(url.pathname)?.[1];
  if (url.origin !== "https://docs.google.com" || url.username || url.password || !id || !validSheetId(id))
    throw new Error(message);
  return id;
}

export const sheetLink = (id: string) => "https://docs.google.com/spreadsheets/d/"+id;

// Only a validated document ID is used. Google account cookies, the Small Talk
// session and sharing parameters never accompany this read-only export.
export async function fetchSheet(id: string, signal: AbortSignal) {
  if (!validSheetId(id)) throw new Error("Проверьте ссылку на таблицу.");
  const fail = "Не удалось открыть таблицу. Проверьте ссылку и доступ на просмотр. Для закрытой таблицы загрузите файл Excel.";
  const res = await fetch(sheetLink(id)+"/export?format=xlsx", {
    signal, credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer",
  }).catch(() => { throw new Error(fail); });
  if (!res.ok || !res.body || res.headers.get("content-type")?.includes("text/html")) throw new Error(fail);
  const reader = res.body.getReader();
  const parts:Uint8Array<ArrayBuffer>[] = [];
  let size=0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size+=value.length;
      if (size>maxSheetBytes) throw new Error("Размер таблицы больше 8 МБ.");
      parts.push(new Uint8Array(value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  const result = await new Blob(parts).arrayBuffer();
  if (size<4 || new DataView(result).getUint32(0)!==0x504b0304) throw new Error(fail);
  return result;
}
