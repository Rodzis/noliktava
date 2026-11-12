import { useState, type FormEvent } from 'react'

type AddProductProps = {
  onProductAdded?: () => void
}

function AddProduct({ onProductAdded }: AddProductProps) {
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setIsSubmitting(true)

    const form = event.currentTarget
    const formData = new FormData(form)

    try {
      const response = await fetch('http://localhost:3000/admin/products', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: formData.get('code'),
          name: formData.get('name'),
          description: formData.get('description'),
          price: Number(formData.get('price')),
        }),
      })
      const result: { error?: string; message?: string } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās pievienot produktu.')
        return
      }

      form.reset()
      setMessage(result.message ?? 'Produkts pievienots.')
      onProductAdded?.()
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="product-form-section">
      <form className="product-form" onSubmit={handleSubmit}>
        <label>Produkta kods<input name="code" maxLength={50} required />
        </label>
        <label>Produkta nosaukums<input name="name" maxLength={150} required />
        </label>
        <label>Produkta apraksts<textarea name="description" rows={4} />
        </label>
        <label>Produkta cena<input name="price" type="number" min={0} step="0.01" required />
        </label>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saglabā...' : 'Pievienot produktu'}
        </button>
      </form>
      {message && <p className="product-form-message" role="status">{message}</p>}
    </section>
  )
}

export default AddProduct
