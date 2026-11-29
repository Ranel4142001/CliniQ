import { toast } from "sonner";
import { showPopup } from "@/lib/popup";

/**
 * App-wide feedback. Successes and failures appear as the centered pop-up (teal for success,
 * red for failure); the rarer info/warning notes and progress use small toasts.
 */
export const notify = {
  success(message: string, description?: string): void {
    showPopup({ variant: "success", title: message, subtitle: description });
  },
  error(message: string, description?: string): void {
    showPopup({ variant: "error", title: message, subtitle: description });
  },
  info(message: string, description?: string): void {
    toast.info(message, { description });
  },
  warning(message: string, description?: string): void {
    toast.warning(message, { description });
  },
  promise<T>(promise: Promise<T>, data: { loading: string; success: string; error: string }): void {
    toast.promise(promise, data);
  },
};
