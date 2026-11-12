import { useState, type FormEvent } from 'react'

export type User = {
  id: number
  name: string
  email: string
  role: 'admin' | 'worker' | 'sorter'
}

type LoginProps = {
  onLoginSuccess: (user: User) => void
}

function Login({ onLoginSuccess }: LoginProps) {
  const [message, setMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const form = event.currentTarget
    const formData = new FormData(form)

    try {
      const response = await fetch('http://localhost:3000/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.get('email'),
          password: formData.get('password'),
        }),
      })
      const result: { error?: string; user?: User } = await response.json()

      if (!response.ok || !result.user) {
        setMessage(result.error ?? 'Neizdevās pieteikties.')
        return
      }

      form.reset()
      onLoginSuccess(result.user)
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    }
  }

  return (
    <main>
      <h1>Pieteikšanās</h1>
      <form onSubmit={handleSubmit}>
        <label>
          E-pasts
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Parole
          <input type="password" name="password" autoComplete="current-password" required />
        </label>
        <button type="submit">Pieteikties</button>
      </form>
      {message && <p role="status">{message}</p>}
    </main>
  )
}

export default Login