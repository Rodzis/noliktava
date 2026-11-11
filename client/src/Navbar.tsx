type NavbarProps = {
  role: 'admin' | 'worker' | 'sorter'
  activePage: string
  onLogout: () => void
  onNavigate: (page: string) => void
}

const adminItems = [
  { page: 'home', label: 'Sākums' },
  { page: 'add-product', label: 'Pievienot produktu' },
  { page: 'products', label: 'Pārvaldīt produktus' },
  { page: 'add-user', label: 'Pievienot lietotāju' },
  { page: 'users', label: 'Lietotāji' },
]

const sorterItems = [
  { page: 'home', label: 'Sākums' },
  { page: 'place-products', label: 'Izvietot preces' },
  { page: 'create-report', label: 'Sagatavot atskaiti' },
  { page: 'data-entry', label: 'Datu ievade' },
]

const workerItems = [
  { page: 'home', label: 'Sākums' },
  { page: 'add-product', label: 'Pievienot produktu' },
  { page: 'products', label: 'Pārvaldīt preces' },
  { page: 'place-order', label: 'Pasūtījumi' },
  { page: 'create-report', label: 'Sagatavot atskaiti' },
]

function Navbar({ role, activePage, onLogout, onNavigate }: NavbarProps) {
  const items = role === 'admin'
    ? adminItems
    : role === 'sorter'
    ? sorterItems
    : role === 'worker'
    ? workerItems
    : []

  return (
    <aside className="sidebar">
      <a
        className="sidebar-brand"
        href="#home"
        onClick={(event) => {
          event.preventDefault()
          onNavigate('home')
        }}
      >
        <span>STASHI</span>
      </a>
      <div className="sidebar-divider" />
      <nav className="sidebar-links" aria-label="Galvenā navigācija">
        {items.map((item) => (
          <button
            className={`sidebar-link${activePage === item.page ? ' is-active' : ''}`}
            key={item.page}
            type="button"
            aria-current={activePage === item.page ? 'page' : undefined}
            onClick={() => onNavigate(item.page)}
          >
            {item.label}
          </button>
        ))}
        <button className="sidebar-link" type="button" onClick={onLogout}>
          Iziet
        </button>
      </nav>
    </aside>
  )
}

export default Navbar