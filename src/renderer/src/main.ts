import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { useAppearanceStore } from '@renderer/stores/appearance'
import 'pdfjs-dist/web/pdf_viewer.css'
import './styles/base.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

void useAppearanceStore(pinia).initialize()

app.mount('#app')