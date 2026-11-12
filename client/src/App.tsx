import { useState } from 'react'
import './App.css'
import Login, { type User } from './Login'
import Navbar from './Navbar'
import Users from './pages/Users'
import AddProduct from './pages/AddProduct'
import AddUser from './pages/AddUser'
import Products from './pages/Products'
import PlaceOrder from './pages/PlaceOrder'
import MakeReport from './pages/MakeReport'
import PlaceProducts from './pages/PlaceProducts'
import DataEntry from './pages/DataEntry'

type Page =
  | 'login'
  | 'home'
  | 'add-product'
  | 'add-user'
  | 'users'
  | 'place-order'
  | 'create-report'
  | 'products'
  | 'place-products'
  | 'data-entry'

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
        setMessage(result.error ?? 'Neizdevās izrakstīties no sistēmas.')
        return
      }

      setUser(null)
      setPage('login')
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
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
            role={user?.role ?? 'sorter'}
            activePage={page}
            onLogout={handleLogout}
            onNavigate={(nextPage) => {
              if (
                nextPage === 'home' ||
                nextPage === 'add-product' ||
                nextPage === 'products' ||
                nextPage === 'add-user' ||
                nextPage === 'users' ||
                nextPage === 'place-order'||
                nextPage === 'create-report' ||
                nextPage === 'place-products' ||
                nextPage === 'data-entry'
              ) {
                setPage(nextPage)
              }
            }}
          />
          <main>
            <h1>
              {page === 'home' && `Laipni lūgts, ${user?.name ?? ''}!`}
              {page === 'add-product' && 'Pievienot produktu'}
              {page === 'products' && 'Produkti'}
              {page === 'add-user' && 'Pievienot lietotāju'}
              {page === 'users' && 'Lietotāji'}
              {page === 'place-order' && 'Pasūtījumi'}
              {page === 'place-products' && 'Izvietot preces'}
              {page === 'data-entry' && 'Datu ievade'}
              {page === 'create-report' && 'Pārskati'}
            </h1>
            {page === 'add-product' && <AddProduct />}
            {page === 'products' && <Products canDelete={user?.role === 'admin'} />}
            {page === 'add-user' && <AddUser />}
            {page === 'users' && <Users />}
            {page === 'place-order' && <PlaceOrder />}
            {page === 'place-products' && <PlaceProducts />}
            {page === 'data-entry' && <DataEntry />}
            {page === 'create-report' && <MakeReport role={user?.role ?? 'worker'} />}
            {message && <p role="alert">{message}</p>}
          </main>
        </div>
      )}
    </div>
  )
}

export default App
