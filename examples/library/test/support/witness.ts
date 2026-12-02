/** A missing observation should fail the case and enter its normal cleanup path. */
export async function witness<T>(event: Promise<T>, description: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const missing = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out waiting for ' + description)), 10000);
  });
  try {
    return await Promise.race([event, missing]);
  } finally {
    clearTimeout(timer);
  }
}
