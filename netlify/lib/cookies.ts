export function readCookie(req: Request | undefined, name: string) {
  const header = req?.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

export function cookieHeader(name: string, value: string, maxAgeSeconds: number) {
  const encoded = encodeURIComponent(value)
  return `${name}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
}
