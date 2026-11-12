import { useEffect, useState, type FormEvent } from "react";

type ProductProps ={
    canDelete: boolean
    reloadKey?: number
    onProductUpdated?: () => void
}

type Product = {
    id: number
    code: string
    name: string
    description: string | null
    price: number | string
}

type ProductForm = {
    code: string
    name: string
    description: string
    price: number | string
}

const emptyProductForm: ProductForm = {
    code: "",
    name: "",
    description: "",
    price: ""
}

function Products({
    canDelete,
    reloadKey = 0,
    onProductUpdated,
}: ProductProps) {
    const [products, setProducts] = useState<Product[]>([])
    const [editingProduct, setEditingProduct] = useState<Product | null>(null)
    const [form, setForm] = useState<ProductForm>(emptyProductForm)
    const [message, setMessage] = useState('Ielādē produktus...')
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [isDeleting, setIsDeleting] = useState<number | null>(null)

    useEffect(() => {
        async function loadProducts() {
            try {
                const response = await fetch('http://localhost:3000/admin/products', {
                    credentials: 'include',
                })
                const result: { error?: string; products?: Product[] } = await response.json()

                if (!response.ok) {
                    setMessage(result.error ?? 'Neizdevās ielādēt produktus')
                    return
                }

                setProducts(result.products ?? [])
                setMessage('')
            } catch {
                setMessage('Neizdevās ielādēt produktus ar serveri')
            } finally {
                setIsLoading(false)
            }
        }
        void loadProducts()
    }, [reloadKey])

    function startEditing(product: Product) {
        setEditingProduct(product)
        setForm({
            code: product.code,
            name: product.name,
            description: product.description ?? '',
            price: product.price
        })
        setMessage('')
    }

    async function saveProduct(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()

        if (!editingProduct) return

        const price = Number(form.price)
        if (!Number.isFinite(price) || price < 0) {
            setMessage('Ievadi derīgu cenu.')
            return
        }

        setIsSaving(true)
        setMessage('')

        try {
            const response = await fetch(
                `http://localhost:3000/admin/products/${editingProduct.id}`,
                {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...form, price }),
                },
            )
            const result: { error?: string; product?: Product } = await response.json()

            if (!response.ok) {
                setMessage(result.error ?? 'Neizdevās saglabāt produktu')
                return
            }

            setProducts((current) =>
                current.map((product) =>
                    product.id === editingProduct.id
                        ? { ...product, ...form, description: form.description.trim() || null, price }
                        : product
                )
            )

            setEditingProduct(null)
            setForm(emptyProductForm)
            onProductUpdated?.()
        } catch {
            setMessage('Neizdevās saglabāt produktu ar serveri')
        } finally {
            setIsSaving(false)
        }
    }

    async function deleteProduct(product: Product) {
        if (!confirm('Vai tiešām vēlies dzēst šo produktu?')) return

        setIsDeleting(product.id)
        setMessage('')

        try {
            const response = await fetch(
                `http://localhost:3000/admin/products/${product.id}`,
                {
                    method: 'DELETE',
                    credentials: 'include',
                },
            )
            const result: { error?: string; message?: string } = await response.json()
            if (!response.ok) {
                setMessage(result.error ?? 'Neizdevās dzēst produktu')
                return
            }

            setProducts((current) =>
                current.filter((p) => p.id !== product.id)
            )
            if (editingProduct?.id === product.id) {
                setEditingProduct(null)
                setForm(emptyProductForm)
            }
            setMessage('Produkts ir dzēsts.')
        } catch {
            setMessage('Neizdevās dzēst produktu ar serveri')
        } finally {
            setIsDeleting(null)
        }
    }

    return (
        <section>
      {message && <p role="status">{message}</p>}
      {isLoading ? null : products.length === 0 ? (
        <p>Noliktavā vēl nav produktu.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Kods</th>
              <th>Nosaukums</th>
              <th>Apraksts</th>
              <th>Cena</th>
              <th>Darbības</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td>{product.code}</td>
                <td>{product.name}</td>
                <td>{product.description ?? '—'}</td>
                <td>{Number(product.price).toFixed(2)}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => startEditing(product)}
                    disabled={isDeleting !== null || isSaving}
                  >
                    Rediģēt
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void deleteProduct(product)}
                      disabled={isDeleting !== null || isSaving}
                    >
                      {isDeleting === product.id ? 'Dzēš...' : 'Dzēst'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {editingProduct && (
              <tr>
                <td colSpan={5}>
                  <form className="product-form" onSubmit={saveProduct}>
                    <label>
                      Kods
                      <input
                        value={form.code}
                        onChange={(event) =>
                          setForm({ ...form, code: event.target.value })
                        }
                        maxLength={50}
                        required
                      />
                    </label>
                    <label>
                      Nosaukums
                      <input
                        value={form.name}
                        onChange={(event) =>
                          setForm({ ...form, name: event.target.value })
                        }
                        maxLength={150}
                        required
                      />
                    </label>
                    <label>
                      Apraksts
                      <textarea
                        value={form.description}
                        onChange={(event) =>
                          setForm({ ...form, description: event.target.value })
                        }
                        rows={3}
                      />
                    </label>
                    <label>
                      Cena
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={form.price}
                        onChange={(event) =>
                          setForm({ ...form, price: event.target.value })
                        }
                        required
                      />
                    </label>
                    <button type="submit" disabled={isSaving}>
                      {isSaving ? 'Saglabā...' : 'Saglabāt'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null)
                        setForm(emptyProductForm)
                      }}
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
      )}
    </section>
  )
}

export default Products