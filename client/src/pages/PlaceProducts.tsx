import { useEffect, useState, type FormEvent } from 'react'
import { useSorterOptions } from '../hooks/useSorterOptions'

type ItemCondition = 'good' | 'damaged'

type StockRow = {
  productId: number
  productCode: string
  productName: string
  locationId: number
  locationCode: string
  goodQuantity: number
  damagedQuantity: number
}

type StockResponse = {
  error?: string
  stock?: StockRow[]
}

function PlaceProducts() {
  const { products, locations, message: optionsMessage, isLoading: isOptionsLoading } =
    useSorterOptions()
  const [stock, setStock] = useState<StockRow[]>([])
  const [stockMessage, setStockMessage] = useState('Ielādē atlikumus...')
  const [formMessage, setFormMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [productId, setProductId] = useState('')
  const [fromLocationId, setFromLocationId] = useState('')
  const [toLocationId, setToLocationId] = useState('')
  const [itemCondition, setItemCondition] = useState<ItemCondition>('good')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    let isCurrent = true

    async function loadStock() {
      try {
        const response = await fetch('http://localhost:3000/sorter/stock', {
          credentials: 'include',
        })
        const result: StockResponse = await response.json()

        if (!response.ok) {
          if (isCurrent) {
            setStockMessage(result.error ?? 'Neizdevās ielādēt atlikumus.')
          }
          return
        }

        if (isCurrent) {
          setStock(result.stock ?? [])
          setStockMessage('')
        }
      } catch {
        if (isCurrent) {
          setStockMessage('Neizdevās savienoties ar serveri.')
        }
      }
    }

    void loadStock()
    return () => {
      isCurrent = false
    }
  }, [reloadKey])

  async function submitPlacement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormMessage('')

    const parsedProductId = Number(productId)
    const parsedToLocationId = Number(toLocationId)
    const parsedFromLocationId = fromLocationId ? Number(fromLocationId) : null
    const parsedQuantity = Number(quantity)

    if (
      !Number.isInteger(parsedProductId) || parsedProductId < 1 ||
      !Number.isInteger(parsedToLocationId) || parsedToLocationId < 1 ||
      (parsedFromLocationId !== null &&
        (!Number.isInteger(parsedFromLocationId) || parsedFromLocationId < 1)) ||
      parsedFromLocationId === parsedToLocationId ||
      !Number.isInteger(parsedQuantity) || parsedQuantity < 1
    ) {
      setFormMessage('Pārbaudi preci, lokācijas un daudzumu.')
      return
    }

    setIsSaving(true)

    try {
      const response = await fetch('http://localhost:3000/sorter/placements', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: parsedProductId,
          fromLocationId: parsedFromLocationId,
          toLocationId: parsedToLocationId,
          itemCondition,
          quantity: parsedQuantity,
          notes,
        }),
      })
      const result: { error?: string; message?: string } = await response.json()

      if (!response.ok) {
        setFormMessage(result.error ?? 'Neizdevās reģistrēt izvietojumu.')
        return
      }

      setFormMessage(result.message ?? 'Izvietojums reģistrēts.')
      setFromLocationId('')
      setQuantity('1')
      setNotes('')
      setReloadKey((current) => current + 1)
    } catch {
      setFormMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <section className="product-form-section">
        <h2>Reģistrēt izvietojumu vai pārvietošanu</h2>
        {optionsMessage && <p role="status">{optionsMessage}</p>}
        {formMessage && <p role="status">{formMessage}</p>}
        {!isOptionsLoading && (
          <form className="product-form" onSubmit={submitPlacement}>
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
              No lokācijas
              <select
                value={fromLocationId}
                onChange={(event) => setFromLocationId(event.target.value)}
              >
                <option value="">Jauns izvietojums</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.code}
                    {location.description ? ` — ${location.description}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Uz lokāciju
              <select
                value={toLocationId}
                onChange={(event) => setToLocationId(event.target.value)}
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
              Piezīmes
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>
            <button type="submit" disabled={isSaving || products.length === 0 || locations.length === 0}>
              {isSaving ? 'Saglabā...' : 'Saglabāt izvietojumu'}
            </button>
          </form>
        )}
      </section>

      <section>
        <h2>Preču izvietojums noliktavā</h2>
        {stockMessage && <p role="status">{stockMessage}</p>}
        {!stockMessage && stock.length === 0 && <p>Preču vai lokāciju nav.</p>}
        {stock.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Kods</th>
                <th>Prece</th>
                <th>Lokācija</th>
                <th>Laba</th>
                <th>Bojāta</th>
              </tr>
            </thead>
            <tbody>
              {stock.map((item) => (
                <tr key={`${item.productId}-${item.locationId}`}>
                  <td>{item.productCode}</td>
                  <td>{item.productName}</td>
                  <td>{item.locationCode}</td>
                  <td>{item.goodQuantity}</td>
                  <td>{item.damagedQuantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}

export default PlaceProducts
