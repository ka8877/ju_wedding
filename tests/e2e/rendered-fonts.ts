import type { Page } from '@playwright/test';

/** Reads the typefaces Chromium actually used to paint the element's text. */
export async function renderedFonts(page: Page, selector: string): Promise<string[]> {
  await page.locator(selector).first().waitFor({ state: 'visible' });
  await page.evaluate(() => document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
    return fonts.filter(face => face.glyphCount > 0).map(face => face.familyName);
  } finally {
    await session.detach();
  }
}
