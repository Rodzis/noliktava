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
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setIsSubmitting(true)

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
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1>Pieteikšanās</h1>
        <p className="login-subtitle">Ienāc noliktavas pārvaldības sistēmā</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            <span>E-pasts</span>
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            <span>Parole</span>
            <div className="password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                required
              />
              <button
                className="toggle-btn"
                type="button"
                aria-label={showPassword ? 'Paslēpt paroli' : 'Parādīt paroli'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? 'Paslēpt' : 'Rādīt'}
              </button>
            </div>
          </label>
          <button className="submit-btn" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Piesakās...' : 'Pieteikties'}
          </button>
        </form>
        {message && (
          <p className="login-error" role="alert" aria-live="assertive">
            {message}
          </p>
        )}
      </section>
    </main>
  )
}

export default Login