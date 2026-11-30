import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import { draftFirst, loadModule } from './draft-root.mjs'

// Mirrored from the main copy (PLAN.md CP-6, the P2-8a lesson): `read` now resolves draft-first / main-fallback
// via draft-root.mjs. None of these files (auth feature, layouts css, index.html) are touched by this draft, so
// every read falls back to the main tree.
const read = path => readFileSync(draftFirst(path.replace(/^(\.\.\/)+/, '')), 'utf8')

function compile(path, modules) {
  const code = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const exports = {}
  Function('require', 'exports', code)(id => { if (id in modules) return modules[id]; throw new Error(`unexpected import ${id}`) }, exports)
  return exports
}

const jsx = (type, props) => typeof type === 'function' ? type(props) : ({ type, props })
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'fragment' }
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : !node || typeof node !== 'object' ? [node] : [node, ...(node.props?.children === undefined ? [] : flatten(node.props.children))]
const elements = root => flatten(root).filter(n => n && typeof n === 'object')
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node == null || node === false ? '' : String(node)

// ContactInfo.tsx runs unmodified; only the stylesheet import and the JSX runtime are faked.
const { t } = loadModule(draftFirst('src/shared/i18n/core.ts'))
const { ContactInfo } = compile('../src/features/auth/ContactInfo.tsx', {
  './SocialLinks': compile('../src/features/auth/SocialLinks.tsx', { 'react/jsx-runtime': jsxRuntime, './social-links.css': {} }),
  'react/jsx-runtime': jsxRuntime, './auth.css': {}, '../../shared/i18n': { useI18n: () => ({ t: (key, params) => t(key, params, 'vi') }) },
})
const links = root => elements(root).filter(n => n.type === 'a')

test('AUTH-10: ContactInfo shows phone as plain text and Zalo / Facebook as links that open a new tab safely', () => {
  const root = ContactInfo({ contact: { phone: '0900000001', zaloUrl: 'https://zalo.me/0900000001', facebookUrl: 'https://facebook.com/boss', instagramUrl: 'https://www.instagram.com/example/' } })
  const [phone] = elements(root).filter(n => n.type === 'p')
  assert.equal(textOf(phone), 'Điện thoại: 0900000001')
  const [facebook, zalo, instagram] = links(root)
  assert.equal(instagram.props.href, 'https://www.instagram.com/example/')
  assert.equal(textOf(zalo), 'Zalo')
  assert.equal(zalo.props.href, 'https://zalo.me/0900000001')
  assert.equal(textOf(facebook), 'Facebook')
  assert.equal(facebook.props.href, 'https://facebook.com/boss')
  for (const a of [zalo, facebook, instagram]) {
    assert.equal(a.props.target, '_blank')
    assert.equal(a.props.rel, 'noopener noreferrer')
  }
})

test('TikTok works as the only public channel and rejects unsafe URLs', () => {
  const href = 'https://www.tiktok.com/@example'
  const [link] = links(ContactInfo({ contact: { tiktokUrl: href }, socialOnly: true }))
  assert.equal(link.props.href, href)
  assert.equal(link.props['aria-label'], 'TikTok')
  assert.equal(ContactInfo({ contact: { tiktokUrl: 'javascript:void(0)' } }), null)
})

test('AUTH-10: ContactInfo hides fields that are null and renders nothing when all are null or contact is null', () => {
  const onlyPhone = ContactInfo({ contact: { phone: '0900000001', zaloUrl: null, facebookUrl: null } })
  assert.equal(textOf(onlyPhone), 'Điện thoại: 0900000001')
  assert.deepEqual(links(onlyPhone), [])
  const onlyFacebook = ContactInfo({ contact: { phone: null, zaloUrl: null, facebookUrl: 'https://facebook.com/boss' } })
  assert.equal(elements(onlyFacebook).some(n => n.type === 'p'), false)
  assert.deepEqual(links(onlyFacebook).map(textOf), ['Facebook'])
  assert.equal(ContactInfo({ contact: { phone: null, zaloUrl: null, facebookUrl: null } }), null)
  assert.equal(ContactInfo({ contact: { phone: '', zaloUrl: '', facebookUrl: '' } }), null)
  assert.equal(ContactInfo({ contact: null }), null)
})

test('A11: ContactInfo drops non-https URLs (javascript:, http:, data:, relative) but keeps the phone', () => {
  for (const bad of ['javascript:alert(1)', 'http://zalo.me/1', 'data:text/html,x', '//zalo.me/1', 'zalo.me/1', ' https://zalo.me/1']) {
    const root = ContactInfo({ contact: { phone: '0900000001', zaloUrl: bad, facebookUrl: bad } })
    assert.deepEqual(links(root), [], `link rendered for ${JSON.stringify(bad)}`)
    assert.equal(textOf(root), 'Điện thoại: 0900000001')
  }
  assert.equal(ContactInfo({ contact: { phone: null, zaloUrl: 'javascript:alert(1)', facebookUrl: null } }), null)
})

// usePublicContact.ts runs unmodified; useQuery (the TanStack edge) is faked to capture its options.
test('AUTH-10: usePublicContact shares one query key, caches 5 minutes and calls GET /public/contact', () => {
  let options
  const getPublicContact = () => 'request'
  const { usePublicContact } = compile('../src/features/auth/usePublicContact.ts', {
    '@tanstack/react-query': { useQuery: o => { options = o; return { data: 'result' } } },
    './api': { getPublicContact },
  })
  assert.deepEqual(usePublicContact(), { data: 'result' })
  assert.deepEqual(options.queryKey, ['public', 'contact'])
  assert.equal(options.staleTime, 5 * 60 * 1000)
  assert.equal(options.queryFn, getPublicContact)
  assert.equal(options.select(null).instagramUrl, 'https://www.instagram.com/')
  assert.equal(options.select({ phone: '0900000001' }).tiktokUrl, 'https://www.tiktok.com/')
  const configured = { phone: null, zaloUrl: null, facebookUrl: null, instagramUrl: 'https://www.instagram.com/example/', tiktokUrl: 'https://www.tiktok.com/@example' }
  assert.deepEqual(options.select(configured), configured)
})

test('KIT-02/UI-10: both HTML entries load Manrope and Taviraj 500 + 500 italic from the same font URL', () => {
  const html = read('../index.html')
  const componentsHtml = read('../components.html')
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.googleapis.com" />'))
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />'))
  const fontUrl = html.match(/<link href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)" rel="stylesheet" \/>/)?.[1]
  assert.ok(fontUrl, 'index.html must load Google Fonts')
  assert.ok(componentsHtml.includes(`<link href="${fontUrl}" rel="stylesheet" />`))
  assert.match(fontUrl, /family=Manrope:wght@300;400;500;600/)
  assert.match(fontUrl, /family=Taviraj:ital,wght@[^&]*0,500/)
  assert.match(fontUrl, /family=Taviraj:ital,wght@[^&]*1,500/)
})

test('KIT-01/KIT-07: layouts.css and auth.css add no hex colours, no new fonts, no rgb()', () => {
  for (const file of ['../src/layouts/layouts.css', '../src/features/auth/auth.css']) {
    const css = read(file)
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${file}: hex colour`)
    assert.doesNotMatch(css, /font-family|rgba?\(|hsla?\(/, `${file}: font or colour function`)
  }
})

// schemas.ts runs unmodified on the real zod.
const loginSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).loginSchema((key, params) => t(key, params, 'vi'))
const loginIssues = input => { const r = loginSchema.safeParse(input); return r.success ? [] : r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) }
const okLogin = { phone: '0900000004', password: 'a', remember: false }

test('G-04: loginSchema accepts 10 digits starting with 0 and rejects other phone shapes with "Số điện thoại không hợp lệ"', () => {
  assert.deepEqual(loginIssues(okLogin), [])
  for (const bad of ['090000000', '09000000044', '1900000004', '09000a0004', '09000 00004', ' 090000000 ', '   ', '']) {
    assert.deepEqual(loginIssues({ ...okLogin, phone: bad }), ['phone: Số điện thoại không hợp lệ'], JSON.stringify(bad))
  }
})

test('AUTH-01/07/11, G-04: auth forms trim outer phone whitespace before validation and preserve passwords', () => {
  const schemas = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') })
  const translate = (key, params) => t(key, params, 'vi')
  const input = { ...okLogin, fullName: 'Khách thử', email: 'guest@example.test', password: ' secret123 ' }
  for (const name of ['loginSchema', 'forgotSchema', 'registerSchema']) {
    const schema = schemas[name](translate)
    for (const phone of ['0900000004 ', ' 0900000004', '\t 0900000004 \u00a0']) {
      const parsed = schema.parse({ ...input, phone })
      assert.equal(parsed.phone, '0900000004', `${name}: canonical phone`)
      if ('password' in parsed) assert.equal(parsed.password, input.password, `${name}: password stays exact`)
    }
    for (const phone of ['09000 00004', '09000\t00004', '   ', ' 09000a0004 ']) {
      assert.equal(schema.safeParse({ ...input, phone }).success, false, `${name}: malformed phone ${JSON.stringify(phone)}`)
    }
  }
})

test('AUTH-01: loginSchema requires a password but checks no length', () => {
  assert.deepEqual(loginIssues({ ...okLogin, password: '' }), ['password: Vui lòng nhập mật khẩu'])
  assert.deepEqual(loginIssues({ ...okLogin, password: 'a' }), [])
  assert.deepEqual(loginIssues({ ...okLogin, password: 'x'.repeat(500) }), [])
})

test('AUTH-01: loginSchema keeps remember as a boolean', () => {
  assert.deepEqual(loginIssues({ ...okLogin, remember: true }), [])
  assert.notDeepEqual(loginIssues({ ...okLogin, remember: 'yes' }), [])
})

// ---------- CP-5: forgot / change / reset schemas (real schemas.ts on the real zod) ----------
const forgotSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).forgotSchema((key, params) => t(key, params, 'vi'))
const changePasswordSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).changePasswordSchema((key, params) => t(key, params, 'vi'))
const resetPasswordSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).resetPasswordSchema((key, params) => t(key, params, 'vi'))
const issuesOf = (schema, input) => { const r = schema.safeParse(input); return r.success ? [] : r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) }
const okChange = { currentPassword: 'matkhau123', newPassword: '12345678', confirmPassword: '12345678' }

test('AUTH-03: changePasswordSchema newPassword boundary: 7 characters -> "Mật khẩu tối thiểu 8 ký tự", 8 characters valid, long valid (no maximum)', () => {
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, newPassword: '1234567', confirmPassword: '1234567' }), ['newPassword: Mật khẩu tối thiểu 8 ký tự'])
  assert.deepEqual(issuesOf(changePasswordSchema, okChange), [])
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, newPassword: 'x'.repeat(300), confirmPassword: 'x'.repeat(300) }), [])
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, newPassword: '', confirmPassword: '' }), ['newPassword: Mật khẩu tối thiểu 8 ký tự'])
})

test('AUTH-03/A16: changePasswordSchema confirmation that differs puts "Mật khẩu nhập lại không khớp" on confirmPassword (also when it is empty)', () => {
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, confirmPassword: '12345679' }), ['confirmPassword: Mật khẩu nhập lại không khớp'])
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, confirmPassword: '' }), ['confirmPassword: Mật khẩu nhập lại không khớp'])
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, confirmPassword: '12345678 ' }), ['confirmPassword: Mật khẩu nhập lại không khớp'], 'a trailing space is a difference')
})

test('AUTH-03: changePasswordSchema empty currentPassword -> "Vui lòng nhập mật khẩu hiện tại"; any non-empty current is accepted (no length rule)', () => {
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, currentPassword: '' }), ['currentPassword: Vui lòng nhập mật khẩu hiện tại'])
  assert.deepEqual(issuesOf(changePasswordSchema, { ...okChange, currentPassword: 'a' }), [])
})

test('AUTH-03/AUTH-07: resetPasswordSchema has the same 7/8 boundary and the same confirmation rule; it does not ask for a current password', () => {
  const ok = { newPassword: '12345678', confirmPassword: '12345678' }
  assert.deepEqual(issuesOf(resetPasswordSchema, ok), [])
  assert.deepEqual(issuesOf(resetPasswordSchema, { newPassword: '1234567', confirmPassword: '1234567' }), ['newPassword: Mật khẩu tối thiểu 8 ký tự'])
  assert.deepEqual(issuesOf(resetPasswordSchema, { ...ok, confirmPassword: 'khac' }), ['confirmPassword: Mật khẩu nhập lại không khớp'])
})

test('AUTH-07/G-04: forgotSchema uses the same phone boundary as login (10 digits starting with 0)', () => {
  assert.deepEqual(issuesOf(forgotSchema, { phone: '0900000004' }), [])
  for (const bad of ['090000000', '09000000044', '1900000004', '09000a0004', '09000 00004', '   ', '']) {
    assert.deepEqual(issuesOf(forgotSchema, { phone: bad }), ['phone: Số điện thoại không hợp lệ'], JSON.stringify(bad))
  }
})

// ---------- CP-6: profile schemas (real schemas.ts on the real zod) ----------
const tenantProfileSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).tenantProfileSchema((key, params) => t(key, params, 'vi'))
const staffProfileSchema = compile('../src/features/auth/schemas.ts', { zod: createRequire(import.meta.url)('zod') }).staffProfileSchema((key, params) => t(key, params, 'vi'))
const okStaff = { email: '', contactPhone: '', zaloUrl: '', facebookUrl: '' }

test('AUTH-09: tenantProfileSchema email: empty is valid (sent as null), a@b.vn valid, "abc" -> "Email không hợp lệ", 255 characters valid, 256 refused', () => {
  assert.deepEqual(issuesOf(tenantProfileSchema, { email: '' }), [])
  assert.deepEqual(issuesOf(tenantProfileSchema, { email: 'a@b.vn' }), [])
  for (const bad of ['abc', 'a@', '@b.vn', 'a b@c.vn', 'a@b']) assert.deepEqual(issuesOf(tenantProfileSchema, { email: bad }), ['email: Email không hợp lệ'], JSON.stringify(bad))
  const e255 = `${'a'.repeat(243)}@example.com`
  const e256 = `${'a'.repeat(244)}@example.com`
  assert.equal(e255.length, 255)
  assert.equal(e256.length, 256)
  assert.deepEqual(issuesOf(tenantProfileSchema, { email: e255 }), [])
  assert.deepEqual(issuesOf(tenantProfileSchema, { email: e256 }), ['email: Email không hợp lệ'])
})

test('AUTH-09/trim: the email is trimmed by the schema (spaces around a valid email are fine, spaces only equal empty)', () => {
  assert.equal(tenantProfileSchema.parse({ email: '  a@b.vn  ' }).email, 'a@b.vn')
  assert.equal(tenantProfileSchema.parse({ email: '   ' }).email, '')
})

test('AUTH-09: tenantProfileSchema drops contact keys, so a tenant form can never carry them', () => {
  const parsed = tenantProfileSchema.parse({ email: 'a@b.vn', contactPhone: '0900000002', zaloUrl: 'https://zalo.me/x', facebookUrl: 'x' })
  assert.deepEqual(Object.keys(parsed), ['email'])
})

test('AUTH-09/G-04: staffProfileSchema contactPhone: empty valid, 0900000002 valid, other shapes -> "Số điện thoại không hợp lệ"', () => {
  assert.deepEqual(issuesOf(staffProfileSchema, okStaff), [])
  assert.deepEqual(issuesOf(staffProfileSchema, { ...okStaff, contactPhone: '0900000002' }), [])
  for (const bad of ['090000000', '09000000021', '1900000002', '09000a0002', ' 0900000002', '0900000002 ', '+84900000002']) {
    assert.deepEqual(issuesOf(staffProfileSchema, { ...okStaff, contactPhone: bad }), ['contactPhone: Số điện thoại không hợp lệ'], JSON.stringify(bad))
  }
})

test('AUTH-09: staffProfileSchema zaloUrl / facebookUrl: empty and https:// URLs are valid; http:, no scheme, javascript:, data:, bare "https://" -> "Đường dẫn không hợp lệ"', () => {
  for (const key of ['zaloUrl', 'facebookUrl']) {
    for (const good of ['', 'https://zalo.me/0900000002', 'https://facebook.com/ha.nguyen?ref=a']) assert.deepEqual(issuesOf(staffProfileSchema, { ...okStaff, [key]: good }), [], `${key} ${good}`)
    for (const bad of ['http://zalo.me/x', 'zalo.me/x', 'javascript:alert(1)', 'data:text/html,x', 'ftp://zalo.me/x', '//zalo.me/x', 'https://']) {
      assert.deepEqual(issuesOf(staffProfileSchema, { ...okStaff, [key]: bad }), [`${key}: Đường dẫn không hợp lệ`], `${key} ${bad}`)
    }
  }
})

test('AUTH-09/trim: staffProfileSchema trims URLs; blank-only becomes empty', () => {
  const parsed = staffProfileSchema.parse({ ...okStaff, zaloUrl: '  https://zalo.me/x ', facebookUrl: '   ' })
  assert.equal(parsed.zaloUrl, 'https://zalo.me/x')
  assert.equal(parsed.facebookUrl, '')
})

test('AUTH-09: staffProfileSchema reports every bad field at once, each on its own key', () => {
  assert.deepEqual(
    issuesOf(staffProfileSchema, { email: 'abc', contactPhone: '123', zaloUrl: 'x', facebookUrl: 'http://y' }),
    ['email: Email không hợp lệ', 'contactPhone: Số điện thoại không hợp lệ', 'zaloUrl: Đường dẫn không hợp lệ', 'facebookUrl: Đường dẫn không hợp lệ'],
  )
})

test('AUTH-T1: the draft source never stores the token in localStorage, sessionStorage or document.cookie', () => {
  for (const file of ['../src/shared/api.ts', '../src/app/AuthProvider.tsx', '../src/app/auth-context.ts', '../src/features/auth/api.ts', '../src/features/auth/useSignOut.ts']) {
    assert.doesNotMatch(read(file), /localStorage|sessionStorage|document\.cookie/, file)
  }
})

