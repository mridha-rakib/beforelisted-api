export function createCorsOriginPolicy(clientUrl: string, extraOrigins: string | undefined, environment: string) {
  const normalize = (value: string): string | null => {
    try {
      const url = new URL(value.trim());
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.origin : null;
    }
    catch { return null; }
  };
  const configured = new Set([clientUrl, ...(extraOrigins?.split(",") ?? [])].map(normalize).filter(Boolean));
  return (value: string): boolean => {
    const origin = normalize(value);
    if (!origin) 
      return false;
    if (configured.has(origin)) 
      return true;
    if (environment === "production") 
      return false;
    const url = new URL(origin);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  };
}
