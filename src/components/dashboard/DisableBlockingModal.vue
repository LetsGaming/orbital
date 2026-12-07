<template>
  <ion-modal :is-open="isOpen" @did-dismiss="$emit('close')">
    <ion-header>
      <ion-toolbar>
        <ion-title style="font-family: var(--font-mono); font-size: 16px"
          >Disable All Blocking</ion-title
        >
        <ion-buttons slot="end">
          <ion-button @click="$emit('close')">Cancel</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="page-content">
      <p style="color: var(--text-secondary); margin-bottom: 20px">
        This will disable ad blocking on {{ targetCount }} instance{{
          targetCount !== 1 ? "s" : ""
        }}. Offline instances are skipped.
      </p>
      <div class="field-group">
        <label class="field-label">Duration</label>
        <select v-model.number="duration" class="field-input">
          <option :value="0">Indefinitely</option>
          <option :value="30">30 seconds</option>
          <option :value="60">1 minute</option>
          <option :value="300">5 minutes</option>
          <option :value="600">10 minutes</option>
          <option :value="1800">30 minutes</option>
          <option :value="3600">1 hour</option>
        </select>
      </div>
      <button class="btn btn-danger w-full mt-2" @click="confirm">
        <ion-icon :icon="shieldOutline" />
        Disable Blocking
      </button>
    </ion-content>
  </ion-modal>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import {
  IonModal,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonIcon,
} from "@ionic/vue";
import { shieldOutline } from "ionicons/icons";
import { useAppSettings } from "@/composables/useAppSettings";

export default defineComponent({
  name: "DisableBlockingModal",
  components: {
    IonModal,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonIcon,
  },

  props: {
    isOpen: { type: Boolean, required: true },
    targetCount: { type: Number, default: 0 },
  },

  emits: ["close", "confirm"],

  data() {
    const { settings } = useAppSettings();
    return {
      settings,
      duration: settings.defaultDisableDuration,
      shieldOutline,
    };
  },

  watch: {
    isOpen(open: boolean) {
      if (open) this.duration = this.settings.defaultDisableDuration;
    },
  },

  methods: {
    confirm() {
      this.$emit("confirm", this.duration);
    },
  },
});
</script>
