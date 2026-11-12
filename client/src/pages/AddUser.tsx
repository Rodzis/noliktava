import { useState, type FormEvent } from 'react'

type UserRole = 'admin' | 'worker' | 'sorter'

type CreateUserResponse = {
  error?: string
  message?: string
  temporaryPassword?: string
}

function AddUser() {
  const [message, setMessage] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setTemporaryPassword('')
    setIsSubmitting(true)

    const form = event.currentTarget
    const formData = new FormData(form)

    try {
      const response = await fetch('http://localhost:3000/admin/users', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          role: formData.get('role') as UserRole,
        }),
      })
      const result: CreateUserResponse = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās izveidot lietotāju.')
        return
      }

      form.reset()
      setTemporaryPassword(result.temporaryPassword ?? '')
      setMessage(result.message ?? 'Lietotājs izveidots.')
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="product-form-section">
      <form className="product-form" onSubmit={handleSubmit}>
        <label>
          Vārds
          <input name="name" maxLength={100} autoComplete="name" required />
        </label>
        <label>
          E-pasts
          <input
            name="email"
            type="email"
            maxLength={150}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Loma
          <select name="role" defaultValue="worker">
            <option value="admin">Administrators</option>
            <option value="worker">Darbinieks</option>
            <option value="sorter">Plauktu kārtotājs</option>
          </select>
        </label>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Veido lietotāju...' : 'Pievienot lietotāju'}
        </button>
      </form>

      {message && <p className="product-form-message" role="status">{message}</p>}
      {temporaryPassword && (
        <div className="temporary-password" role="alert">
          <strong>Pagaidu parole — nokopē un nodod lietotājam droši:</strong>
          <code>{temporaryPassword}</code>
          <p>Parole netiks parādīta vēlreiz.</p>
        </div>
      )}
    </section>
  )
}

export default AddUser