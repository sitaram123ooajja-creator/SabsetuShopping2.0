# SabSetu: live karne ke steps

## 1. Accounts banayein (aapke naam par)
- **Twilio**: account banayein, Verify service banayein. Account SID, Auth Token aur Verify Service SID lein.
  Trial account sirf verified numbers par SMS bhejta hai. Sabke liye paid account chahiye.
  Verify settings me sirf un countries ko allow karein jahan aap service dete hain (SMS fraud se bachav).
- **Razorpay**: business KYC karein, **Route** enable karwayein, API keys lein.
- Webhook: `https://aapka-domain/api/webhook/razorpay`, event `order.paid`, apna secret set karein.

## 2. Apne computer par chalayein (Node 22.13 ya naya)
    npm install
    cp .env.example .env      # values bharein
    npm start                 # http://localhost:3000
Pehle Razorpay **test keys** se poora flow check karein, phir live keys lagayein.

## 3. Internet par daalein
- Aisa hosting lein jahan Node/Docker chale aur **permanent disk** ho (VPS, Render, Railway, Fly.io).
- `NODE_ENV=production`, `TRUST_PROXY=1`, `DATA_DIR` set karein. HTTPS zaruri hai.
- Domain jodein. `data/` folder ka roz backup lein.

## 4. Seller verification
1. Seller business add karta hai (status: pending).
2. Aap uske documents check karte hain aur Razorpay Route me linked account banate hain.
3. `ADMIN_PHONE` wale number se login karke Admin page me `acc_...` ID daalein aur Approved karein.
4. Online payment me seller ka hissa (total minus `COMMISSION_PERCENT`) uske account me transfer hota hai.

## Launch se pehle
- Privacy policy, terms, refund policy aur contact page (Razorpay inhe maangta hai).
- Lawyer/CA se marketplace, GST aur data protection niyam confirm karein.
- Refund Razorpay dashboard se karne honge (reverse transfer ke saath). App me refund button nahi hai.
- Bill ek order receipt hai, GST tax invoice nahi.

## Abhi shamil nahi
- Mobile recharge aur bill payment (licensed BBPS/recharge partner ki API chahiye)
- Flight/train/movie ticket ki live inventory
- Delivery tracking, INR ke alawa currency, Coins kharch karna
