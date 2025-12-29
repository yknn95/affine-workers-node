import { cloneHeader, fixUrl, isOriginAllowed, isRefererAllowed, log, respBadRequest, respNotFound } from '@affine/utils';

function extractRealURL(url: string): string {
  try {
    // 如果 URL 包含嵌套的 image-proxy URL，递归提取真实的图片 URL
    const urlObj = new URL(url);
    const nestedUrl = urlObj.searchParams.get('url');
    if (nestedUrl) {
      return extractRealURL(decodeURIComponent(nestedUrl));
    }
    return url;
  } catch (_) {
    return url;
  }
}

export async function imageProxy(request: Request) {
  const origin = request.headers.get('Origin') ?? '';
  const referer = request.headers.get('Referer') ?? '';
  if (!isOriginAllowed(origin) && !isRefererAllowed(referer)) {
    log('Invalid Origin', 'ERROR', { origin, referer });
    return respNotFound();
  }

  const url = new URL(request.url);
  const imageURL = url.searchParams.get('url');
  if (!imageURL) {
    return respBadRequest('Missing "url" parameter');
  }

  // 提取真实的图片 URL（处理嵌套情况）
  const realImageURL = extractRealURL(imageURL);
  const targetURL = fixUrl(realImageURL);
  if (!targetURL) {
    log('Invalid URL', 'ERROR', { origin, url: realImageURL });
    return respBadRequest('Invalid URL', { allowOrigin: origin });
  }

  const imageRequest = new Request(targetURL.toString(), {
    method: 'GET',
    headers: cloneHeader(request.headers),
  });

  const accept = request.headers.get('accept');
  const response = await fetch(imageRequest, {
    cf: {
      image: {
        fit: 'scale-down',
        width: 1280,
        format: accept && /image\/avif/.test(accept) ? 'avif' : 'webp',
      },
    },
  });
  if (response.ok) {
    const modifiedResponse = new Response(response.body);
    modifiedResponse.headers.set('Access-Control-Allow-Origin', request.headers.get('Origin') ?? 'null');
    modifiedResponse.headers.set('Vary', 'Origin');
    modifiedResponse.headers.set('Access-Control-Allow-Methods', 'GET');
    const contentType = response.headers.get('Content-Type');
    contentType && modifiedResponse.headers.set('Content-Type', contentType);
    const contentDisposition = response.headers.get('Content-Disposition');
    contentDisposition && modifiedResponse.headers.set('Content-Disposition', contentDisposition);
    return modifiedResponse;
  } else {
    log('Failed to fetch image', 'ERROR', {
      origin,
      url: realImageURL,
      status: response.status,
    });
    return respBadRequest('Failed to fetch image', { allowOrigin: origin });
  }
}

