import { useEffect, useState, type FormEvent } from 'react'

type User = {
  id: number
  name: string
  email: string
  role: 'admin' | 'worker' | 'sorter'
  is_active: boolean
}

const roleLabels: Record<User['role'], string> = {
  admin: 'Administrators',
  worker: 'Darbinieks',
  sorter: 'Plauktu kārtotājs',
}

function Users() {
  const [users, setUsers] = useState<User[]>([])
  const [message, setMessage] = useState('Ielādē lietotājus...')
  const [editingUserId, setEditingUserId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<User['role']>('worker')
  const [isSaving, setIsSaving] = useState(false)
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null)

  useEffect(() => {
    async function loadUsers() {
      try {
        const response = await fetch('http://localhost:3000/admin/users', {
          credentials: 'include',
        })

        const result: { error?: string; users?: User[] } = await response.json()

        if (!response.ok) {
          setMessage(result.error ?? 'Neizdevās ielādēt lietotājus.')
          return
        }

        setUsers(result.users ?? [])
        setMessage('')
      } catch {
        setMessage('Neizdevās izveidot savienojumu ar serveri.')
      }
    }

    void loadUsers()
  }, [])

  function startEditing(user: User) {
    setEditingUserId(user.id)
    setName(user.name)
    setEmail(user.email)
    setRole(user.role || 'worker')
    setMessage('')
  }

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (editingUserId === null) return

    setIsSaving(true)
    setMessage('')

    try {
      const response = await fetch(
        `http://localhost:3000/admin/users/${editingUserId}`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, role }),
        },
      )

      const result: { error?: string; message?: string } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās saglabāt izmaiņas.')
        return
      }

      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.id === editingUserId
            ? { ...user, name: name.trim(), email: email.trim(), role }
            : user,
        ),
      )

      setEditingUserId(null)
      setMessage(result.message ?? 'Izmaiņas saglabātas.')
    } catch {
      setMessage('Neizdevās izveidot savienojumu ar serveri.')
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteUser(userId: number) {
    const confirmed = window.confirm(
      'Vai tiešām vēlaties dzēst šo lietotāju? Šī darbība ir neatgriezeniska.',
    )

    if (!confirmed) return

    setDeletingUserId(userId)
    setMessage('')

    try {
      const response = await fetch(
        `http://localhost:3000/admin/users/${userId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      )

      const result: { error?: string; message?: string } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās dzēst lietotāju.')
        return
      }

      setUsers((currentUsers) =>
        currentUsers.filter((item) => item.id !== userId),
      )

      if (editingUserId === userId) {
        setEditingUserId(null)
      }

      setMessage(result.message ?? 'Lietotājs dzēsts.')
    } catch {
      setMessage('Neizdevās izveidot savienojumu ar serveri.')
    } finally {
      setDeletingUserId(null)
    }
  }

  return (
    <>
      {message && <p role="status">{message}</p>}

      <table>
        <thead>
          <tr>
            <th>Vārds</th>
            <th>E-pasts</th>
            <th>Loma</th>
            <th>Statuss</th>
            <th>Darbības</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>{user.name}</td>
              <td>{user.email}</td>
              <td>{roleLabels[user.role]}</td>
              <td>{user.is_active ? 'Aktīvs' : 'Neaktīvs'}</td>
              <td>
                <button type="button" onClick={() => startEditing(user)}>
                  Rediģēt
                </button>

                <button
                  type="button"
                  onClick={() => deleteUser(user.id)}
                  disabled={deletingUserId === user.id}
                >
                  {deletingUserId === user.id ? 'Dzēš...' : 'Dzēst'}
                </button>
              </td>
            </tr>
          ))}

          {editingUserId !== null && (
            <tr>
              <td colSpan={5}>
                <form className="product-form" onSubmit={saveUser}>
                  <label>
                    Vārds
                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      maxLength={100}
                      required
                    />
                  </label>

                  <label>
                    E-pasts
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      maxLength={150}
                      required
                    />
                  </label>

                  <label>
                    Loma
                    <select
                      value={role}
                      onChange={(event) =>
                        setRole(event.target.value as User['role'])
                      }
                    >
                      <option value="admin">Administrators</option>
                      <option value="worker">Darbinieks</option>
                      <option value="sorter">Plauktu kārtotājs</option>
                    </select>
                  </label>

                  <button type="submit" disabled={isSaving}>
                    {isSaving ? 'Saglabā...' : 'Saglabāt'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingUserId(null)}
                    disabled={isSaving}
                  >
                    Atcelt
                  </button>
                </form>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  )
}

export default Users