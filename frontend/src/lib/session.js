// Session conservée dans le localStorage (mêmes clés qu'avant : les sessions existantes restent valides).
export const readSession = () => {
  const token = localStorage.getItem('token')
  const userId = localStorage.getItem('userId')
  return token && userId ? { token, userId: Number(userId) } : null
}

export const saveSession = (token, userId) => {
  localStorage.setItem('token', token)
  localStorage.setItem('userId', String(userId))
}

export const clearSession = () => {
  localStorage.removeItem('token')
  localStorage.removeItem('userId')
}
