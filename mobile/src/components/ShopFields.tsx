import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { C } from '../theme/colors';
import { ownGesture } from './SwipeTabs';
const groups = ['WOMEN', 'MEN', 'TEENAGERS', 'CHILDREN'] as const;
export type Audience = (typeof groups)[number];

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
const key = (s: string) => clean(s).toLowerCase();
export const servicesFrom = (s: string) =>
  Array.from(
    new Map(
      s
        .split(',')
        .map(clean)
        .filter(Boolean)
        .map((x) => [key(x), x]),
    ).values(),
  );
const catalogue = {
  "Women's wear": ['Blouse', 'Saree', 'Saree Blouse', 'Salwar Suit', 'Anarkali', 'Lehenga', 'Kurti', 'Gowns'],
  "Men's wear": ['Shirts', 'Trousers', 'Suits', 'Blazers', 'Kurta', 'Sherwani', 'Waistcoats'],
  "Children's wear": ['Kids Dresses', 'School Uniforms', 'Traditional Wear', 'Party Wear'],
  'More services': ['Alterations', 'Custom embroidery', 'Repairs', 'Dress', 'Jacket', 'Hoodie', 'Jeans'],
};
const skills = [
  'Bridal Wear',
  'Designer Blouses',
  "Men's Formal Wear",
  "Women's Ethnic Wear",
  'Custom Embroidery',
  'Alterations',
  'Wedding Outfits',
  'Traditional Wear',
  'Premium Bespoke Tailoring',
  'Kids Wear',
];
function Choices({ value, set, services }: { value: string; set: (v: string) => void; services?: string }) {
  const [open, toggle] = React.useState(false),
    [query, search] = React.useState(''),
    [error, warn] = React.useState('');
  const selected = servicesFrom(value),
    chosen = new Set(selected.map(key));
  const suggested = skills.filter(
    (_, i) =>
      (/blouse|lehenga|saree|gown|kurti/i.test(services || '') && [0, 1, 3, 4, 6].includes(i)) ||
      (/suit|blazer|shirt|trouser/i.test(services || '') && [2, 8].includes(i)) ||
      (/kids|school/i.test(services || '') && i === 9),
  );
  const groups: Record<string, string[]> =
    services === undefined
      ? catalogue
      : {
          'Suggested for your services': suggested,
          'All other specialties': skills.filter((x) => !suggested.includes(x)),
        };
  const title = services === undefined ? 'services' : 'specializations';
  const update = (list: string[]) => {
    const next = list.join(', ');
    if (
      list.length > 60 ||
      list.some((x) => x.length > 90) ||
      (services !== undefined && next.length > 500)
    ) {
      warn('Selection too long. Shorten a name or remove an item.');
      return;
    }
    set(next);
    warn('');
    search('');
  };
  const chips = (items: string[], active: boolean) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 6 }}>
      {items.map((x) => (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: active }}
          key={key(x)}
          onPress={() => update(active ? selected.filter((y) => key(y) !== key(x)) : [...selected, x])}
          style={{
            maxWidth: '100%',
            padding: 10,
            borderRadius: 19,
            backgroundColor: active ? C.wine : C.cream,
          }}
        >
          <Text style={{ color: active ? 'white' : C.wine }}>
            {x}
            {active ? '  ×' : '  +'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <View>
      {chips(selected, true)}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={field}
        onPress={() => {
          toggle(!open);
          search('');
        }}
      >
        <Text style={{ color: C.wine, fontWeight: '700' }}>
          {open ? 'Done' : 'Choose ' + title} · {selected.length} selected
        </Text>
      </Pressable>
      {open && (
        <View style={{ gap: 7, marginTop: 8 }}>
          <TextInput
            accessibilityLabel={'Search ' + title}
            value={query}
            onChangeText={search}
            maxLength={90}
            style={field}
            placeholderTextColor={C.muted}
            placeholder="Search or add a custom name"
          />
          {!!clean(query) &&
            !chosen.has(key(query)) &&
            !Object.values(groups)
              .flat()
              .some((x) => key(x) === key(query)) && (
              <Pressable
                style={{ padding: 10 }}
                onPress={() =>
                  update([...selected, ...servicesFrom(query).filter((x) => !chosen.has(key(x)))])
                }
              >
                <Text style={{ color: C.wine }}>+ Add “{clean(query)}”</Text>
              </Pressable>
            )}
          {Object.entries(groups).map(([name, items]) => {
            const matches = items.filter((x) => !chosen.has(key(x)) && key(x).includes(key(query)));
            return matches.length ? (
              <View key={name}>
                <Text style={{ color: C.muted }}>{name}</Text>
                {chips(matches, false)}
              </View>
            ) : null;
          })}
        </View>
      )}
      {!!error && <Text style={{ color: C.wine }}>{error}</Text>}
    </View>
  );
}
const label = { fontSize: 15, fontWeight: '800', color: C.wine, marginTop: 16 } as const;
const field = {
  borderWidth: 1,
  borderColor: C.border,
  backgroundColor: C.card,
  color: C.text,
  borderRadius: 14,
  padding: 14,
  fontSize: 15,
  marginTop: 8,
};
type Props = {
  audiences: Audience[];
  setAudiences: (v: Audience[]) => void;
  services: string;
  setServices: (v: string) => void;
  specialty: string;
  setSpecialty: (v: string) => void;
  required?: boolean;
};
export function ShopFields({
  audiences,
  setAudiences,
  services,
  setServices,
  specialty,
  setSpecialty,
  required,
}: Props) {
  return (
    <View onTouchStart={ownGesture}>
      <Text style={label}>01 Customer audience *</Text>
      <Text style={{ color: C.muted, marginVertical: 8 }}>Select all the groups you serve.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {groups.map((g) => {
          const selected = audiences.includes(g),
            name = g[0] + g.slice(1).toLowerCase();
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={name}
              key={g}
              onPress={() => setAudiences(selected ? audiences.filter((x) => x !== g) : [...audiences, g])}
              style={{
                borderRadius: 24,
                backgroundColor: selected ? C.wine : C.cream,
                paddingHorizontal: 14,
                paddingVertical: 13,
              }}
            >
              <Text style={{ fontWeight: '700', color: selected ? 'white' : C.wine }}>
                {name}
                {selected ? ' ✓' : ' +'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={label}>02 Services / garment categories *</Text>
      <Choices value={services} set={setServices} />
      <Text style={label}>03 Specialization{required ? ' *' : ''}</Text>
      <Choices value={specialty} set={setSpecialty} services={services} />
    </View>
  );
}
