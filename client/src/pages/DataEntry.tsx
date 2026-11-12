import { useState, type FormEvent } from 'react'
import { useSorterOptions } from '../hooks/useSorterOptions'

type ItemCondition = 'good' | 'damaged'
type Adjustment = 'increase' | 'decrease'

function DataEntry() {
  const { products, locations, message, isLoading } = useSorterOptions()
  const [productId, setProductId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [itemCondition, setItemCondition] = useState<ItemCondition>('good')
  const [adjustment, setAdjustment] = useState<Adjustment>('increase')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [resultMessage, setResultMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  async function submitAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResultMessage('')

    const parsedProductId = Number(productId)
    const parsedLocationId = Number(locationId)
    const parsedQuantity = Number(quantity)

    if (
      !Number.isInteger(parsedProductId) || parsedProductId < 1 ||
      !Number.isInteger(parsedLocationId) || parsedLocationId < 1 ||
      !Number.isInteger(parsedQuantity) || parsedQuantity < 1 ||
      !notes.trim()
    ) {
      setResultMessage('Izvēlies preci un lokāciju, ievadi daudzumu un izmaiņu iemeslu.')
      return
    }

    if (
      adjustment === 'decrease' &&
      !window.confirm('Vai tiešām samazināt izvēlētās preces atlikumu?')
    ) {
      return
    }

    setIsSaving(true)

    try {
      const response = await fetch('http://localhost:3000/sorter/data-entry', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: parsedProductId,
          locationId: parsedLocationId,
          itemCondition,
          adjustment,
          quantity: parsedQuantity,
          notes: notes.trim(),
        }),
      })
      const result: { error?: string; message?: string } = await response.json()

      if (!response.ok) {
        setResultMessage(result.error ?? 'Neizdevās saglabāt datu izmaiņas.')
        return
      }

      setResultMessage(result.message ?? 'Datu izmaiņas saglabātas.')
      setQuantity('1')
      setNotes('')
    } catch {
      setResultMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="product-form-section">
      {message && <p role="status">{message}</p>}
      {resultMessage && <p role="status">{resultMessage}</p>}
      {!isLoading && (
        <form className="product-form" onSubmit={submitAdjustment}>
          <label>
            Prece
            <select
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              required
            >
              <option value="">Izvēlies preci</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.code} — {product.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lokācija
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              required
            >
              <option value="">Izvēlies lokāciju</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code}
                  {location.description ? ` — ${location.description}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Preces stāvoklis
            <select
              value={itemCondition}
              onChange={(event) => setItemCondition(event.target.value as ItemCondition)}
            >
              <option value="good">Laba</option>
              <option value="damaged">Bojāta</option>
            </select>
          </label>
          <label>
            Izmaiņas veids
            <select
              value={adjustment}
              onChange={(event) => setAdjustment(event.target.value as Adjustment)}
            >
              <option value="increase">Palielināt atlikumu</option>
              <option value="decrease">Samazināt atlikumu</option>
            </select>
          </label>
          <label>
            Daudzums
            <input
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </label>
          <label>
            Izmaiņu iemesls
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={500}
              rows={3}
              required
            />
          </label>
          <button type="submit" disabled={isSaving || products.length === 0 || locations.length === 0}>
            {isSaving ? 'Saglabā...' : 'Saglabāt izmaiņas'}
          </button>
        </form>
      )}
    </section>
  )
}

export default DataEntry
