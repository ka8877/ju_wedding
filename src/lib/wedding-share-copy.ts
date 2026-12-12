export const weddingShareTitle = '조현범 ♡ 권주영 결혼합니다.';
export const weddingShareDescription = '27년 2월 20일 토요일 낮 12시 30분 HD현대그룹 글로벌R&D센터 아산홀';

export function weddingShareCopy(names: string) {
  return {
    title: `${names.replace(' · ', ' ♡ ')} 결혼합니다.`,
    description: weddingShareDescription,
  };
}

// A new shared URL lets messengers fetch the current card again.
export const weddingShareRevision = 'wedding-20270220';
export function weddingPreviewUrl(href: string) {
  const url = new URL(href);
  url.searchParams.set('og', weddingShareRevision);
  return url;
}
