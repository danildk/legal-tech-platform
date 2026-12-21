// Таб-навигация: Обзор / Дела / Задачи / Профиль.

import { Tabs } from 'expo-router';
import { Text } from 'react-native';

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <Text className={`text-lg ${focused ? 'text-olive' : 'text-muted'}`} accessibilityRole="text">
      {glyph}
    </Text>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#3f5137',
        tabBarInactiveTintColor: '#5e6558',
        tabBarStyle: { backgroundColor: '#fffefa', borderTopColor: '#e4e6dc' },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Обзор',
          tabBarIcon: ({ focused }) => <TabIcon glyph="⌂" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="cases"
        options={{
          title: 'Дела',
          tabBarIcon: ({ focused }) => <TabIcon glyph="▤" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: 'Задачи',
          tabBarIcon: ({ focused }) => <TabIcon glyph="◷" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Профиль',
          tabBarIcon: ({ focused }) => <TabIcon glyph="◉" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
