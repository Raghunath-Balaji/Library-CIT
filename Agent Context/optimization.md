# Low-Connectivity & QR Optimization Plan

## Problem Statement
In the current student self-checkout flow (`QRScannerScreen.native.tsx` / `QRScannerScreen.web.tsx`), scanning and borrowing a book requires two live network round-trips over the student's Wi‑Fi:
1. `LibraryApiService.getBookById(clean)` — queries Firestore to resolve the book and copy ID.
2. `LendingService.submitBorrowRequest(...)` — writes a pending borrow request to Firestore and waits for an acknowledgment before showing the bill and waiting for admin approval.

Inside library stacks where Wi‑Fi is weak or intermittent, either step can stall or fail, even though QR scanning itself does not require internet access.

---

## Primary Solution: Admin Desk Checkout (Low-Connectivity Mode)
Shift all live Firestore reads and writes from the student's weak Wi‑Fi to the **librarian's Ethernet-connected desk terminal**.

### 1. Offline-Capable Persistent Login (Student Side)
- Firebase Auth already uses `AsyncStorage` (`getReactNativePersistence` in `frontend/src/config/firebase.ts`), but cold-starting with zero Wi‑Fi can still fail when fetching the user's Firestore profile document (`studentId`, `name`, `department`).
- **Optimization**: Cache the resolved `UserProfile` object in `AsyncStorage` inside `frontend/src/services/authService.ts` so students can open the app completely offline in the stacks and immediately access their Student Pass QR.

### 2. Student Pass QR (Zero Wi‑Fi Needed)
- Generate a compact **Student Pass QR** locally on the student's device using `frontend/src/services/qrEngine.ts` (e.g., `{"type":"student","studentId":"STU-9921","name":"Raghu","dept":"CSE"}`).
- Accessible directly from the student's Profile (or quick-access pass button) with zero network dependency.

### 3. Admin Desk Checkout & Return Scanner (Over Ethernet)
Add a **Desk Mode** in the Admin interface (`AdminCatalogScreen.tsx`):
- **Issue Flow**:
  1. **Scan Student QR** -> loads student name, ID, and department on screen for quick visual verification at the desk.
  2. **Scan Book QR(s)** (or enter copy ID manually) -> resolves book copies over Ethernet and queues 1 or more titles in the desk session.
  3. **Tap "Issue Books"** -> directly creates active loans in Firestore and decrements `availableCount` in a single atomic step (bypassing the pending borrow request handshake).
- **Return Flow**:
  1. **Scan Book QR** -> identifies the active borrower.
  2. **Tap "Confirm Return"** -> closes the loan and queues the book directly into the Admin Reshelve list.
- **Eventual Student Sync**: Once the student's phone regains Wi‑Fi or cellular connectivity, `subscribeToBooks` and `LendingService` automatically reflect the newly issued/returned books in Collections.

---

## Secondary Optimizations (For Spotty Self-Checkout & Catalog Browsing)
If students still use self-checkout on weak Wi‑Fi, the following optimizations eliminate scan-time failures:

1. **In-Memory + `AsyncStorage` Catalog Cache**:
   - Maintain a warm `copyId -> Book` and `bookId -> Book` index populated by `subscribeToBooks` and persisted to `AsyncStorage` (falling back to bundled `assets/data/books.json`).
   - Resolve `getBookById()` synchronously from cache in `< 1ms` with a `3–4s` network timeout guard before falling back.
2. **Compact Metadata Inside Book QR Payloads**:
   - Encode minimal fallback metadata directly in Book QRs (`qrEngine.ts` / `QRCodeModal.tsx`), e.g. `{"i":"CLRS-1","t":"Intro to Algorithms","a":"Cormen","s":"SH-CS-1"}`, so newly added books still display title, author, and shelf even if the student's cache is stale and offline.
3. **Optimistic Offline Outbox Queue**:
   - Store pending self-checkout borrow requests in a persistent `AsyncStorage` outbox immediately on tap and display the bill with a `"Weak signal — retrying sync"` indicator, flushing automatically when connectivity returns.
4. **Web Firestore Local Persistence**:
   - Enable `persistentLocalCache()` in `frontend/src/config/firebase.ts` on Web to cache reads and queue writes natively.
