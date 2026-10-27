function signup() {
  return (
    <div className="signup">
        <h1>Signup</h1>
        <form onSubmit={(event) => event.preventDefault()}>
            <label>
                Email
                <input type="email" name="email" autoComplete="email" required />
            </label>
            <label>
                Password
                <input type="password" name="password" autoComplete="current-password" required />
            </label>
            <button type="submit">Signup</button>
        </form>
    </div>
  )
}

export default signup