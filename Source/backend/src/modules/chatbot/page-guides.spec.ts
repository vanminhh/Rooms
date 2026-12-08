import { GUIDE_AREAS, PAGE_GUIDES, findGuide, pageGuideTool } from './page-guides.js';

// CHAT-40/41: page guides. Expected pages come from docs/spec/30-frontend.md.

describe('Page guides (CHAT-40, CHAT-41)', () => {
  it('CHAT-40: every staff, Boss, tenant and guest page of 30-frontend has a guide, with at least one step', () => {
    const paths = PAGE_GUIDES.map(g => g.path);
    for (const path of ['/ql', '/ql/toa-nha', '/ql/toa-nha/:id', '/ql/phong', '/ql/lich-hen', '/ql/hop-dong', '/ql/hop-dong/:id', '/ql/chi-so',
      '/ql/hoa-don', '/ql/hoa-don/:id', '/ql/don-gia', '/ql/yeu-cau', '/ql/xe', '/ql/thong-bao', '/ql/bao-cao', '/ql/tai-khoan', '/ql/nhom', '/ql/viec',
      '/ql/giao-dich', '/ql/duyet-gia', '/ql/nhan-su', '/ql/cai-dat', '/ql/nhat-ky',
      '/thue', '/thue/hoa-don', '/thue/hoa-don/:id', '/thue/hop-dong', '/thue/hop-dong/:id', '/thue/yeu-cau', '/thue/yeu-cau/:id', '/thue/thong-bao', '/thue/tai-khoan',
      '/toi', '/toi/lich-hen/:id', '/toi/tai-khoan', '/phong', '/phong/:id', '/toa/:id', '/dang-nhap', '/dang-ky', '/quen-mat-khau', '/doi-mat-khau']) {
      expect(paths, path).toContain(path);
    }
    expect(new Set(paths).size).toBe(paths.length);
    for (const g of PAGE_GUIDES) expect(g.steps.length, g.path).toBeGreaterThan(0);
  });

  it('CHAT-40: a real path with an id finds its page; query strings are ignored', () => {
    expect(findGuide(GUIDE_AREAS.boss, '/ql/hoa-don/12')).toMatchObject({ path: '/ql/hoa-don/:id', title: 'Chi tiết hóa đơn' });
    expect(findGuide(GUIDE_AREAS.tenant, '/thue/hoa-don/7?x=1')).toMatchObject({ path: '/thue/hoa-don/:id' });
    expect(findGuide(GUIDE_AREAS.public, '/phong/12/')).toMatchObject({ path: '/phong/:id' });
    expect(findGuide(GUIDE_AREAS.public, '/phong')).toMatchObject({ path: '/phong' });
  });

  it('CHAT-40/41, TEAM-14: team pages are guides for both managers and the Boss', () => {
    for (const areas of [GUIDE_AREAS.manager, GUIDE_AREAS.boss]) {
      expect(findGuide(areas, '/ql/nhom')).toMatchObject({ path: '/ql/nhom', title: 'Nhóm' });
      expect(findGuide(areas, '/ql/viec?view=today')).toMatchObject({ path: '/ql/viec', title: 'Việc' });
    }
    for (const areas of [GUIDE_AREAS.tenant, GUIDE_AREAS.public]) {
      for (const path of ['/ql/nhom', '/ql/viec']) {
        const result = findGuide(areas, path) as { pages: { path: string }[] };
        expect(result.pages.some(p => p.path === path)).toBe(false);
      }
    }
  });

  it('CHAT-41: each assistant only reads its own areas; an unknown or forbidden path returns that assistant page list', () => {
    const manager = findGuide(GUIDE_AREAS.manager, '/ql/cai-dat') as { pages: { path: string }[] };
    expect(manager.pages.map(p => p.path)).toContain('/ql/hoa-don');
    expect(manager.pages.map(p => p.path)).not.toContain('/ql/cai-dat');
    expect(findGuide(GUIDE_AREAS.boss, '/ql/cai-dat')).toMatchObject({ path: '/ql/cai-dat' });
    const visitor = findGuide(GUIDE_AREAS.public, '/ql/hoa-don/1') as { pages: { path: string }[] };
    expect(visitor.pages.some(p => p.path.startsWith('/ql') || p.path.startsWith('/thue'))).toBe(false);
    expect(findGuide(GUIDE_AREAS.tenant, '/toi/lich-hen/3')).toMatchObject({ path: '/toi/lich-hen/:id' });
    expect(findGuide(GUIDE_AREAS.tenant, '/ql')).toHaveProperty('pages');
  });

  it('CHAT-40: the page_guide tool returns the same JSON as findGuide', async () => {
    const tool = pageGuideTool(GUIDE_AREAS.tenant) as unknown as { name: string; run: (i: unknown) => Promise<string> };
    expect(tool.name).toBe('page_guide');
    expect(JSON.parse(await tool.run({ path: '/thue/hoa-don/7' }))).toEqual(findGuide(GUIDE_AREAS.tenant, '/thue/hoa-don/7'));
    expect(JSON.parse(await tool.run({}))).toEqual(findGuide(GUIDE_AREAS.tenant));
  });
});
