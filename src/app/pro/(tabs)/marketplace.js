import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, useApi, useInvalidate } from '../../../api/hooks';
import { money } from '../../../components/pro/money';
import { PayBadge } from '../../../components/PayBadge';
import { RecordPayment } from '../../../components/pro/RecordPayment';
import { Badge, Button, Card, EmptyState, Header, ProductCover, QueryView, Row, Screen, Segmented, SectionTitle, StatCard, styles } from '../../../components/ui';
import { isLive, isWorkshop, kindLabel, workshopWhen } from '../../../data/marketplace';
import { colors } from '../../../theme';
import { confirm, notify } from '../../../utils/alert';

const REVIEW = { pending: ['In review', 'tan'], rejected: ['Changes needed', 'danger'] };

function ProductRow({ product: p, sold, onEdit, onDelete }) {
  const review = REVIEW[p.reviewStatus];
  return (
    <Card style={{ marginBottom: 10, padding: 12 }}>
      <Row gap={12}>
        <View style={{ width: 72 }}><ProductCover product={p} height={80} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontWeight: '700', color: colors.primary }]}>{p.title}</Text>
          <Text style={styles.muted}>{isWorkshop(p) ? workshopWhen(p) : p.subtitle}</Text>
          <Row gap={6} style={{ marginTop: 6, flexWrap: 'wrap' }}>
            <Badge label={kindLabel(p)} tone={isLive(p) ? 'primary' : 'tan'} />
            <Badge label={p.price ? `$${p.price}` : 'Free'} tone="muted" />
            {isLive(p) && <Badge label={`${sold}${p.seats ? ` / ${p.seats}` : ''} registered`} tone="success" />}
            {review && <Badge label={review[0]} tone={review[1]} />}
            {p.published === false && <Badge label="Unpublished" tone="muted" />}
          </Row>
          {p.reviewStatus === 'rejected' && !!p.reviewNote && <Text style={[styles.muted, { marginTop: 4, color: colors.danger }]}>{p.reviewNote}</Text>}
        </View>
        <View style={{ gap: 14 }}>
          <Pressable hitSlop={8} onPress={onEdit}><Ionicons name="create-outline" size={20} color={colors.primary} /></Pressable>
          <Pressable hitSlop={8} onPress={onDelete}><Ionicons name="trash-outline" size={20} color={colors.danger} /></Pressable>
        </View>
      </Row>
    </Card>
  );
}

function MoneyRow({ label, value, strong, tone = colors.text }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
      <Text style={[styles.body, strong && { fontWeight: '700' }]}>{label}</Text>
      <Text style={[styles.body, { fontWeight: strong ? '700' : '600', color: tone }]}>{value}</Text>
    </Row>
  );
}

export default function ProMarketplace() {
  const [tab, setTab] = useState('products');
  const invalidate = useInvalidate();
  const productsQ = useApi('/pro/products?limit=50');
  const salesQ = useApi(tab === 'orders' ? '/pro/sales?limit=50' : null);
  const earningsQ = useApi(tab === 'earnings' ? '/pro/earnings' : null);
  const myProducts = productsQ.data?.items ?? [];
  const myOrders = salesQ.data?.items ?? [];
  const m = earningsQ.data?.earnings.marketplace;
  const workshops = myProducts.filter(isWorkshop);
  const resources = myProducts.filter((p) => !isWorkshop(p));
  const rateLabel = m?.rate == null ? 'not set' : `${Math.round(m.rate * 1000) / 10}%`;

  const remove = (p) => confirm('Delete product?', `"${p.title}" will be removed from the marketplace.`, async () => {
    try {
      await api('DELETE', `/pro/products/${p.id}`);
    } catch (e) {
      // Bought products can't be deleted; offer to unpublish instead.
      if (e.status !== 409) return notify('Couldn’t delete', e.message);
      return confirm('Unpublish instead?', e.message, async () => {
        await api('PUT', `/pro/products/${p.id}/published`, { published: false }).catch((err) => notify('Couldn’t unpublish', err.message));
        invalidate('/pro/products', '/products');
      }, 'Unpublish');
    }
    invalidate('/pro/products', '/products');
  }, 'Delete', true);
  const row = (p) => (
    <ProductRow key={p.id} product={p} sold={p.sold ?? 0} onEdit={() => router.push(`/pro/product-form?id=${p.id}`)} onDelete={() => remove(p)} />
  );

  return (
    <Screen>
      <Header title="Marketplace" subtitle="Share your knowledge." />
      <Segmented
        value={tab}
        onChange={setTab}
        style={{ marginBottom: 14 }}
        options={[{ value: 'products', label: 'My Products' }, { value: 'orders', label: 'Orders' }, { value: 'earnings', label: 'Earnings' }]}
      />

      {tab === 'products' && (
        <>
          <Button title="Add New Product" icon="add" onPress={() => router.push('/pro/product-form')} />
          <Text style={[styles.muted, { marginTop: 8 }]}>New products and changes are reviewed by the Shift & Thrive team before clients see them.</Text>
          {productsQ.isLoading || productsQ.error ? <QueryView query={productsQ} /> : myProducts.length === 0 ? (
            <EmptyState icon="book-outline" title="No products yet" message="Host live or recorded workshops, or sell digital resources like guides and worksheets." />
          ) : (
            <>
              {workshops.length > 0 && <SectionTitle>Workshops</SectionTitle>}
              {workshops.map(row)}
              {resources.length > 0 && <SectionTitle>Digital Resources</SectionTitle>}
              {resources.map(row)}
            </>
          )}
        </>
      )}

      {tab === 'orders' && (salesQ.isLoading || salesQ.error ? <QueryView query={salesQ} /> : myOrders.length === 0 ? (
        <EmptyState icon="receipt-outline" title="No orders yet" />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {myOrders.map((o, i) => (
            <View key={o.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.body, { fontWeight: '600' }]}>{o.productTitle ?? 'Removed product'}</Text>
                  <Text style={styles.muted}>{o.buyerName} · {new Date(o.createdAt).toLocaleDateString()}</Text>
                </View>
                <Text style={{ fontWeight: '700', color: colors.primary }}>{o.price ? `$${o.price}` : 'Free'}</Text>
              </Row>
              {o.price > 0 && <PayBadge pay={o.pay} due="still to receive" style={{ marginTop: 6 }} />}
              <RecordPayment
                outstanding={o.price > 0 ? o.pay?.outstanding : 0}
                onSave={async (body) => {
                  try {
                    await api('POST', `/orders/${o.id}/payments`, body);
                  } catch (e) {
                    notify('Couldn’t record the payment', e.message);
                    throw e;
                  } finally {
                    invalidate('/pro/sales', '/pro/earnings', '/pro/dashboard');
                  }
                }}
              />
            </View>
          ))}
        </Card>
      ))}

      {tab === 'earnings' && (earningsQ.isLoading || earningsQ.error || !m ? <QueryView query={earningsQ} /> : (
        <>
          <Row gap={10}>
            <StatCard value={money(m.net)} label="Your earnings" />
            <StatCard value={m.count} label="Orders" />
          </Row>
          <Card style={{ marginTop: 14, paddingVertical: 8 }}>
            <MoneyRow label="Payments received" value={money(m.collected)} />
            <MoneyRow label={`Platform commission (${rateLabel})`} value={`−${money(m.commission)}`} tone={colors.danger} />
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
            <MoneyRow label="Your earnings" value={money(m.net)} strong tone={colors.success} />
          </Card>
          <Text style={[styles.muted, { marginTop: 12 }]}>Counts payments received. Buyers pay you or Shift & Thrive offline.</Text>
        </>
      ))}
    </Screen>
  );
}
