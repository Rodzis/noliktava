import { useState } from 'react'
import './App.css'
import Login, { type User } from './Login'
import Navbar from './Navbar'

type Page = 'login' | 'home' | 'add-product' | 'add-user' | 'users'

function App() {
  const [page, setPage] = useState<Page>('login')
  const [user, setUser] = useState<User | null>(null)
  const [message, setMessage] = useState('')

  async function handleLogout() {
    setMessage('')

    try {
      const response = await fetch('http://localhost:3000/auth/logout', {
        method: 'POST',
        credentials: 'include',
      })
      const result: { error?: string } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Could not log out.')
        return
      }

      setUser(null)
      setPage('login')
    } catch {
      setMessage('Could not connect to the server.')
    }
  }

  return (
    <div className="App">
      {page === 'login' ? (
        <Login
          onLoginSuccess={(loggedInUser) => {
            setUser(loggedInUser)
            setPage('home')
          }}
        />
      ) : (
        <div className="dashboard">
          <Navbar
            role={user?.role ?? 'organizer'}
            activePage={page}
            onLogout={handleLogout}
            onNavigate={(nextPage) => {
              if (
                nextPage === 'home' ||
                nextPage === 'add-product' ||
                nextPage === 'add-user' ||
                nextPage === 'users'
              ) {
                setPage(nextPage)
              }
            }}
          />
          <main>
            <h1>
              {page === 'home' && `Laipni lūgts, ${user?.name ?? ''}!`}
              {page === 'add-product' && 'Pievienot produktu'}
              {page === 'add-user' && 'Pievienot lietotāju'}
              {page === 'users' && 'Lietotāji'}
            </h1>
            {page !== 'home' && <p>Šī sadaļa vēl nav izveidota.</p>}
            {message && <p role="alert">{message}</p>}
          </main>
        </div>
      )}
    </div>
  )
}

export default App
