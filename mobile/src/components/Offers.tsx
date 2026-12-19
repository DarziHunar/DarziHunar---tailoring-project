import {Fold} from './Atelier';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Field, Button } from './OrderTools';
import { apiRequest } from '../services/api';
import { C } from '../theme/colors';
import { Alert } from '../utils/appAlert';
const fields = {
  code: 'Code',
  value: 'Discount value',
  minimum: 'Minimum quote (INR)',
  cap: 'Maximum saving (INR)',
  maxUses: 'Total uses',
  perUser: 'Uses per account',
  starts: 'Start (UTC, YYYY-MM-DD)',
  ends: 'End, exclusive (UTC, YYYY-MM-DD)',
  services: 'Categories or exact service names, comma separated. Blank for all',
};
const empty = {
  code: '',
  value: '10',
  minimum: '0',
  cap: '500',
  maxUses: '100',
  perUser: '1',
  starts: new Date().toISOString().slice(0, 10),
  ends: '',
  services: '',
  percent: true,
  active: true,
};
type Offer = typeof empty;
export function Offers({ token }: { token: string }) {
  const [scope,scopeTo]=useState('Groups');
  const [categories, show] = useState<{ key: string; label?:string; active: boolean }[]>([]);
  const [offers, list] = useState<Offer[]>([]),
    [form, edit] = useState(empty),
    [body, set] = useState('');
  const url = '/admin/coupons';
  const load = React.useCallback(
    async (t: string) => {
      show(await apiRequest<typeof categories>('/admin/categories', { token: t }));
      const rows = await apiRequest<(Omit<Offer, 'services'> & { services: string[] })[]>(url, { token: t });
      list(rows.map((row) => ({ ...row, services: row.services.join(', ') })));
    },
    [url],
  );
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void load(token).catch(() => Alert.alert('Could not load coupons'));
    });
    return () => cancelAnimationFrame(frame);
  }, [token, load]);
  async function save() {
    const payload = {
      ...form,
      code: form.code.trim().toUpperCase(),
      services: form.services
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      value: +form.value,
      minimum: +form.minimum,
      cap: +form.cap,
      maxUses: +form.maxUses,
      perUser: +form.perUser,
    };
    await apiRequest(url, { method: 'POST', token, body: payload });
    await load(token);
    edit(empty);
    Alert.alert('Coupon saved');
  }
  return (
    <View style={{ padding: 16, borderRadius: 18, backgroundColor: C.card }}>
      <Text style={{ color: C.wine, fontSize: 19, fontWeight: '800' }}>Marketplace tools</Text>
      <Fold title="Coupons and discounts">
      {offers.map((o) => (
        <Button
          key={o.code}
          title={o.code + ' · ' + (o.active ? 'Active' : 'Paused') + ' · Edit'}
          run={() => edit({ ...o, starts: o.starts.slice(0, 10), ends: o.ends.slice(0, 10) })}
        />
      ))}
      <Text style={{ color: C.muted, marginVertical: 8 }}>
        Save with an existing code to update that offer. A new code creates a separate offer.
      </Text>
      <Button title="New coupon" run={() => edit(empty)} />
      <Button
        title={form.percent ? 'Percentage · switch to fixed' : 'Fixed INR · switch to percentage'}
        run={() => edit({ ...form, percent: !form.percent })}
      />
      {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
        <Field
          key={k}
          label={k === 'value' ? (form.percent ? 'Percentage off (1–100)' : 'Fixed saving (INR)') : fields[k]}
          value={String(form[k])}
          set={(v) => edit({ ...form, [k]: v })}
        />
      ))}
      <Button
        title={form.active ? 'Active · tap to pause' : 'Paused · tap to activate'}
        run={() => edit({ ...form, active: !form.active })}
      />
      <Button title="Save coupon" disabled={!form.code.trim() || !form.starts || !form.ends} run={save} />
      </Fold><Fold title="Catalogue availability">
      <Text style={{ marginTop: 20, fontWeight: '800', color: C.wine }}>Catalogue availability</Text>
      <Text style={{color:C.muted,marginTop:7}}>Pausing a garment group hides every service in it. Choose a section to manage a single service.</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{['Groups','Women','Men','Teen','Child'].map(item=><Button key={item} title={(scope===item?'✓ ':'')+item} run={()=>scopeTo(item)}/>)}</View>
      {categories.filter(c=>scope==='Groups'?!c.label:c.key.startsWith(scope.toLowerCase()+'-')).map((c) => (
        <Button
          key={c.key}
          title={(c.label?c.key.split('-')[0]+' · '+c.label:c.key) + (c.active ? ' · Pause' : ' · Publish')}
          run={async () => {
            await apiRequest('/admin/categories/' + c.key, {
              token,
              method: 'PATCH',
              body: { active: !c.active },
            });
            await load(token);
          }}
        />
      ))}
      </Fold><Fold title="Send an announcement">
      <Field label="Announcement to all users" value={body} set={set} />
      <Button
        title="Send announcement to everyone"
        disabled={!body.trim()}
        run={async () => {
          const result = await apiRequest<{ count: number }>('/notifications/announcement', {
            method: 'POST',
            token,
            body: { body },
          });
          set('');
          Alert.alert('Announcement added', result.count + ' inboxes updated.');
        }}
      />
    </Fold></View>
  );
}
