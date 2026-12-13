const NON_PROXY_TYPES = new Set(['selector', 'urltest', 'direct', 'block']);
const RESERVED_TAGS = new Set(['DIRECT', 'VPN', 'VPN Auto']);

export interface BuildConfigResult {
  config: any;
  proxyCount: number;
  endpointCount: number;
}

interface Prepared {
  proxies: any[];
  proxyTags: string[];
}

function prepare(subscription: any): Prepared {
  const outbounds = subscription?.outbounds;
  if (!Array.isArray(outbounds)) {
    throw new Error('subscription.outbounds phải là mảng');
  }

  const urltestGroups = outbounds.filter((o: any) => o?.type === 'urltest');
  const selectorGroups = outbounds.filter((o: any) => o?.type === 'selector');
  if (urltestGroups.length !== 1) {
    throw new Error(
      `cần đúng 1 urltest trong subscription, thấy ${urltestGroups.length}`,
    );
  }
  if (selectorGroups.length !== 1) {
    throw new Error(
      `cần đúng 1 selector trong subscription, thấy ${selectorGroups.length}`,
    );
  }

  const proxies = outbounds.filter(
    (o: any) => !NON_PROXY_TYPES.has(o?.type),
  );
  if (proxies.length === 0) {
    throw new Error('subscription không có proxy nào');
  }

  const proxyTags = proxies.map((o: any) => o.tag);
  const collisions = proxyTags.filter((tag) => RESERVED_TAGS.has(tag));
  if (collisions.length > 0) {
    throw new Error(`tag trùng với tag reserved: ${collisions.join(', ')}`);
  }

  return { proxies, proxyTags };
}

export function buildConfig(
  template: any,
  subscription: any,
): BuildConfigResult {
  const { proxies, proxyTags } = prepare(subscription);

  const vpnAuto = {
    type: 'urltest',
    tag: 'VPN Auto',
    outbounds: proxyTags,
    url: 'https://www.gstatic.com/generate_204',
    interval: '5m',
    tolerance: 100,
  };

  const vpn = {
    type: 'selector',
    tag: 'VPN',
    outbounds: ['VPN Auto', 'DIRECT', ...proxyTags],
    default: 'VPN Auto',
  };

  return {
    config: {
      ...template,
      endpoints: [],
      outbounds: [...proxies, { type: 'direct', tag: 'DIRECT' }, vpnAuto, vpn],
    },
    proxyCount: proxies.length,
    endpointCount: 0,
  };
}

export function buildIosConfig(
  template: any,
  subscription: any,
): BuildConfigResult {
  const { proxies, proxyTags } = prepare(subscription);

  const vpn = {
    type: 'selector',
    tag: 'VPN',
    outbounds: ['DIRECT', ...proxyTags],
    default: proxyTags[0],
  };

  return {
    config: {
      ...template,
      endpoints: [],
      outbounds: [...proxies, { type: 'direct', tag: 'DIRECT' }, vpn],
    },
    proxyCount: proxies.length,
    endpointCount: 0,
  };
}
