type NavbarProps = {
  role: 'admin' | 'worker' | 'organizer'
  onLogout: () => void
  onNavigate: (page: string) => void
}

const adminItems = [
  { page: 'home', label: 'Sākums' },
  { page: 'add-product', label: 'Pievienot produktu' },
  { page: 'add-user', label: 'Pievienot lietotāju' },
  { page: 'users', label: 'Lietotāji' },
]

function Navbar({ role, onLogout, onNavigate }: NavbarProps) {
  const items = role === 'admin'
    ? adminItems
    : [{ page: 'home', label: 'Sākums' }]

  return (
    <aside className="sidebar">
      <header className="sidebar-brand">STASHI</header>
      <nav aria-label="Galvenā navigācija">
        {items.map((item) => (
          <button
            key={item.page}
            type="button"
            onClick={() => onNavigate(item.page)}
          >
            {item.label}
          </button>
        ))}
        <button type="button" onClick={onLogout}>Iziet</button>
      </nav>
    </aside>
  )
}

export default Navbar