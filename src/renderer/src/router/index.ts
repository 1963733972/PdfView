import { createRouter, createWebHashHistory } from 'vue-router'
import ReaderWorkspace from '@renderer/components/ReaderWorkspace.vue'
import WelcomeView from '@renderer/components/WelcomeView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'welcome',
      component: WelcomeView
    },
    {
      path: '/reader',
      name: 'reader',
      component: ReaderWorkspace
    }
  ]
})
