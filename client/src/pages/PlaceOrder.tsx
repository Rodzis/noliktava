import { useCallback, useEffect, useState, type FormEvent } from 'react'
import AddProduct from './AddProduct'
import Products from './Products'

type Product = {
  id: number
  code: string
  name: string
}

type Location = {
  id: number
  code: string
  description: string | null
}

type OrderType = 'incoming' | 'outgoing'
type OrderStatus = 'new' | 'processing' | 'completed' | 'cancelled'

type Order = {
  id: number
  orderType: OrderType
  status: OrderStatus
  partnerName: string
  notes: string | null
  createdAt: string
  createdBy: string | null
  items: {
    productCode: string
    productName: string
    locationCode: string
    quantity: number
    unitPrice: number | string
  }[]
}

const statusLabels: Record<OrderStatus, string> = {
  new: 'Jauns',
  processing: 'Procesā',
  completed: 'Pabeigts',
  cancelled: 'Atcelts',
}

const nextActions: Record<OrderStatus, { status: OrderStatus; label: string }[]> = {
  new: [
    { status: 'processing', label: 'Procesā' },
    { status: 'cancelled', label: 'Atcelt' },
  ],
  processing: [
    { status: 'completed', label: 'Pabeigt' },
    { status: 'cancelled', label: 'Atcelt' },
  ],
  completed: [],
  cancelled: [],
}

function PlaceOrder() {
  const [activeTab, setActiveTab] = useState<'orders' | 'products'>('orders')
  const [productRefreshKey, setProductRefreshKey] = useState(0)
  const [products, setProducts] = useState<Product[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [orderType, setOrderType] = useState<OrderType>('incoming')
  const [partnerName, setPartnerName] = useState('')
  const [productId, setProductId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('Ielādē preces un lokācijas...')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  const [orders, setOrders] = useState<Order[]>([])
  const [ordersMessage, setOrdersMessage] = useState('Ielādē pasūtījumus...')
  const [statusMessage, setStatusMessage] = useState('')
  const [isOrdersLoading, setIsOrdersLoading] = useState(true)
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const response = await fetch('http://localhost:3000/worker/orders', {
        credentials: 'include',
      })
      const result: { error?: string; orders?: Order[] } = await response.json()

      if (!response.ok) {
        setOrdersMessage(result.error ?? 'Neizdevās ielādēt pasūtījumus.')
        return
      }

      setOrders(result.orders ?? [])
      setOrdersMessage('')
    } catch {
      setOrdersMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsOrdersLoading(false)
    }
  }, [])

  useEffect(() => {
    async function loadOptions() {
      try {
        const response = await fetch('http://localhost:3000/worker/order-options', {
          credentials: 'include',
        })
        const result: {
          error?: string
          products?: Product[]
          locations?: Location[]
        } = await response.json()

        if (!response.ok) {
          setMessage(result.error ?? 'Neizdevās ielādēt pasūtījuma datus.')
          return
        }

        setProducts(result.products ?? [])
        setLocations(result.locations ?? [])
        setMessage('')
      } catch {
        setMessage('Neizdevās savienoties ar serveri.')
      } finally {
        setIsLoading(false)
      }
    }

    void loadOptions()
    void loadOrders()
  }, [loadOrders, productRefreshKey])

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const parsedProductId = Number(productId)
    const parsedLocationId = Number(locationId)
    const parsedQuantity = Number(quantity)

    if (
      !Number.isInteger(parsedProductId) ||
      parsedProductId < 1 ||
      !Number.isInteger(parsedLocationId) ||
      parsedLocationId < 1 ||
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1
    ) {
      setMessage('Izvēlies preci un lokāciju, un ievadi derīgu daudzumu.')
      return
    }

    setIsSaving(true)

    try {
      const response = await fetch('http://localhost:3000/worker/orders', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderType,
          partnerName,
          notes,
          items: [
            {
              productId: parsedProductId,
              locationId: parsedLocationId,
              quantity: parsedQuantity,
            },
          ],
        }),
      })
      const result: { error?: string; orderId?: number } = await response.json()

      if (!response.ok) {
        setMessage(result.error ?? 'Neizdevās izveidot pasūtījumu.')
        return
      }

      setMessage(`Pasūtījums #${result.orderId} izveidots.`)
      setPartnerName('')
      setNotes('')
      setQuantity('1')
      await loadOrders()
    } catch {
      setMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setIsSaving(false)
    }
  }

  async function updateOrderStatus(order: Order, status: OrderStatus) {
    if (status === 'completed') {
      const stockAction = order.orderType === 'incoming' ? 'palielināsies' : 'samazināsies'
      const confirmed = window.confirm(
        `Pabeidzot pasūtījumu, noliktavas atlikums ${stockAction}. Turpināt?`,
      )
      if (!confirmed) return
    }

    setUpdatingOrderId(order.id)
    setStatusMessage('')

    try {
      const response = await fetch(
        `http://localhost:3000/worker/orders/${order.id}/status`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        },
      )
      const result: { error?: string } = await response.json()

      if (!response.ok) {
        setStatusMessage(result.error ?? 'Neizdevās mainīt pasūtījuma statusu.')
        return
      }

      setStatusMessage('Pasūtījuma statuss atjaunināts.')
      await loadOrders()
    } catch {
      setStatusMessage('Neizdevās savienoties ar serveri.')
    } finally {
      setUpdatingOrderId(null)
    }
  }

  return (
    <>
      <div className="order-tabs">
        <button
          type="button"
          aria-pressed={activeTab === 'orders'}
          onClick={() => setActiveTab('orders')}
        >
          Pasūtījumi
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'products'}
          onClick={() => setActiveTab('products')}
        >
          Produkti
        </button>
      </div>

      {activeTab === 'orders' ? (
        <>
          <section className="product-form-section">
            {message && <p role="status">{message}</p>}

            {!isLoading && (
              <form className="product-form" onSubmit={submitOrder}>
                <label>
                  Pasūtījuma veids
                  <select
                    value={orderType}
                    onChange={(event) => setOrderType(event.target.value as OrderType)}
                  >
                    <option value="incoming">Saņemšana no piegādātāja</option>
                    <option value="outgoing">Nosūtīšana klientam</option>
                  </select>
                </label>

                <label>
                  Piegādātājs vai klients
                  <input
                    value={partnerName}
                    onChange={(event) => setPartnerName(event.target.value)}
                    maxLength={150}
                    required
                  />
                </label>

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
                    rows={3}
                  />
                </label>

                <button
                  type="submit"
                  disabled={isSaving || products.length === 0 || locations.length === 0}
                >
                  {isSaving ? 'Saglabā...' : 'Izveidot pasūtījumu'}
                </button>
              </form>
            )}
          </section>

          <section>
            <h2>Pasūtījumu saraksts</h2>

            {ordersMessage && <p role="status">{ordersMessage}</p>}
            {statusMessage && <p role="status">{statusMessage}</p>}

            {!isOrdersLoading && !ordersMessage && orders.length === 0 && (
              <p>Pasūtījumu vēl nav.</p>
            )}

            {!isOrdersLoading && orders.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Nr.</th>
                    <th>Veids</th>
                    <th>Partneris</th>
                    <th>Preces</th>
                    <th>Statuss</th>
                    <th>Izveidoja</th>
                    <th>Izveidots</th>
                    <th>Darbības</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td>{order.id}</td>
                      <td>{order.orderType === 'incoming' ? 'Saņemšana' : 'Nosūtīšana'}</td>
                      <td>{order.partnerName}</td>
                      <td>
                        {(order.items ?? [])
                          .map(
                            (item) =>
                              `${item.productCode} — ${item.productName} (${item.quantity}; ${item.locationCode})`,
                          )
                          .join(', ')}
                      </td>
                      <td>{statusLabels[order.status]}</td>
                      <td>{order.createdBy ?? '—'}</td>
                      <td>{new Date(order.createdAt).toLocaleString('lv-LV')}</td>
                      <td>
                        {nextActions[order.status].length === 0
                          ? '—'
                          : nextActions[order.status].map((action) => (
                              <button
                                key={action.status}
                                type="button"
                                onClick={() => void updateOrderStatus(order, action.status)}
                                disabled={updatingOrderId === order.id}
                              >
                                {action.label}
                              </button>
                            ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : (
        <>
          <h2>Preču katalogs</h2>
          <AddProduct
            onProductAdded={() =>
              setProductRefreshKey((current) => current + 1)
            }
          />
          <Products
            canDelete={false}
            reloadKey={productRefreshKey}
            onProductUpdated={() =>
              setProductRefreshKey((current) => current + 1)
            }
          />
        </>
      )}
    </>
  )
}

export default PlaceOrder