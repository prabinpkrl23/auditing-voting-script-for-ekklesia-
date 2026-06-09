export class IpfsClient {
  readonly gatewayBase: string;

  constructor(gatewayBase = "https://ipfs.io/ipfs") {
    this.gatewayBase = gatewayBase;
  }

  async fetchBytes(cid: string, path = ""): Promise<Uint8Array> {
    const gateway = this.gatewayBase.replace(/\/+$/, "");
    const suffix = path ? `/${path.replace(/^\/+/, "")}` : "";
    const response = await fetch(`${gateway}/${cid}${suffix}`);
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`IPFS ${response.status} for ${cid}${suffix}: ${body}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  async fetchJson<T>(cid: string, path = ""): Promise<{ raw: Uint8Array; json: T }> {
    const raw = await this.fetchBytes(cid, path);
    return {
      raw,
      json: JSON.parse(new TextDecoder().decode(raw)) as T,
    };
  }
}
