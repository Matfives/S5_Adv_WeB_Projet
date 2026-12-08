CREATE DATABASE IF NOT EXISTS Restaurant;
USE Restaurant;

DROP TABLE IF EXISTS serve;
DROP TABLE IF EXISTS order_;
DROP TABLE IF EXISTS dish;
DROP TABLE IF EXISTS Users;
DROP TABLE IF EXISTS Restaurants;

CREATE TABLE Restaurants (
    rest_id INT AUTO_INCREMENT,
    rest_name VARCHAR(50),
    rest_adress VARCHAR(50),
    rest_size VARCHAR(50),
    rest_phone INT,
    rest_hours VARCHAR(50),
    CONSTRAINT pk_restaurants PRIMARY KEY (rest_id)
);

CREATE TABLE Users (
    user_id INT AUTO_INCREMENT,
    user_name VARCHAR(50) NOT NULL,
    user_email VARCHAR(100) NOT NULL UNIQUE,
    user_password_hash VARCHAR(255) NOT NULL,
    user_type VARCHAR(50) NOT NULL DEFAULT 'customer', -- 'customer' ou 'administrator'
    user_phone VARCHAR(50),
    user_birthdate VARCHAR(50),
    user_city VARCHAR(50),
    rest_id INT NULL,
    CONSTRAINT pk_users PRIMARY KEY (user_id),
    CONSTRAINT fk_users_restaurant FOREIGN KEY (rest_id) REFERENCES Restaurants(rest_id) ON DELETE SET NULL
);

CREATE TABLE dish (
    dish_id INT AUTO_INCREMENT,
    dish_type VARCHAR(50),
    dish_name VARCHAR(50),
    dish_price DECIMAL(15,2),
    dish_calories VARCHAR(50),
    dish_ingredients VARCHAR(50),
    CONSTRAINT pk_dish PRIMARY KEY (dish_id)
);

CREATE TABLE order_ (
    user_id INT,
    dish_id INT,
    order_id VARCHAR(50) NOT NULL,
    order_quantity INT NOT NULL DEFAULT 1,
    order_finalSum DECIMAL(15,2),
    order_date DATE,
    order_hour TIME,
    order_table INT,
    order_AdressBill VARCHAR(50),
    CONSTRAINT pk_order_ PRIMARY KEY (order_id, user_id, dish_id),
    CONSTRAINT fk_order_user FOREIGN KEY (user_id) REFERENCES Users(user_id),
    CONSTRAINT fk_order_dish FOREIGN KEY (dish_id) REFERENCES dish(dish_id)
);

CREATE TABLE serve (
    user_id INT,
    user_id_1 INT,
    CONSTRAINT pk_serve PRIMARY KEY (user_id, user_id_1),
    CONSTRAINT fk_serve_livreur FOREIGN KEY (user_id) REFERENCES Users(user_id),
    CONSTRAINT fk_serve_client FOREIGN KEY (user_id_1) REFERENCES Users(user_id)
);

INSERT INTO Restaurants (rest_name, rest_adress, rest_size, rest_phone, rest_hours) VALUES
('Le Gourmet', '12 Rue de Paris', 'Grand', 145236987, '09:00-23:00'),
('Pizza Roma', '5 Avenue Rome', 'Moyen', 145236988, '10:00-22:00'),
('Sushi World', '8 Rue Tokyo', 'Petit', 145236989, '11:00-21:00'),
('Burger House', '20 Rue Chicago', 'Moyen', 145236990, '10:00-23:00'),
('Le Petit Bistro', '3 Rue Lyon', 'Petit', 145236991, '08:00-20:00'),
('Curry Palace', '15 Rue Delhi', 'Grand', 145236992, '11:00-22:00'),
('Taco Fiesta', '7 Rue Mexico', 'Moyen', 145236993, '10:00-23:00'),
('Kebab Express', '9 Rue Ankara', 'Petit', 145236994, '11:00-02:00'),
('Pasta Amore', '4 Rue Milan', 'Moyen', 145236995, '09:00-22:00'),
('Ocean Grill', '18 Rue Marseille', 'Grand', 145236996, '10:00-23:00');

INSERT INTO Users (user_name, user_email, user_password_hash, user_type, user_phone, user_birthdate, user_city, rest_id) VALUES
('Jean Dupont', 'customer@mail.com', '$2b$10$goEgHreuE2gOyb.7Qtou8OXqW38YStemvk7M8e77sS/x7Dxekwr3u', 'customer', '0601020304', '1990-05-12', 'Paris', 1),
('Marie Curie', 'marie.curie@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'customer', '0601020305', '1985-03-21', 'Lyon', 2),
('Ali Ben', 'admin@mail.com', '$2b$10$goEgHreuE2gOyb.7Qtou8OXqW38YStemvk7M8e77sS/x7Dxekwr3u', 'administrator', '0601020306', '1995-07-09', 'Marseille', 3),
('Sophie Martin', 'sophie.martin@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'customer', '0601020307', '1992-11-30', 'Paris', 4),
('Karim Said', 'karim.said@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'administrator', '0601020308', '1998-01-15', 'Toulouse', 5),
('Emma Bernard', 'emma.bernard@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'customer', '0601020309', '1988-09-25', 'Nice', 6),
('Lucas Petit', 'lucas.petit@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'administrator', '0601020310', '1996-02-18', 'Nantes', 7),
('Chloe Robert', 'chloe.robert@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'customer', '0601020311', '1993-06-05', 'Lille', 8),
('Yassine Amar', 'yassine.amar@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'administrator', '0601020312', '1994-12-01', 'Bordeaux', 9),
('Julie Moreau', 'julie.moreau@mail.com', '$2b$10$7EqJtq98hPqEX7fNZaFWoOhi5r6K7w5kX5R5Z5Y5Z5Y5Z5Y5Z5Y5O', 'customer', '0601020313', '1991-04-17', 'Strasbourg', 10);

INSERT INTO dish (dish_type, dish_name, dish_price, dish_calories, dish_ingredients) VALUES
('Entree', 'Salade Cesar', 8.50, '350', 'Salade, Poulet, Parmesan'),
('Plat', 'Pizza Margherita', 12.00, '800', 'Tomate, Mozzarella, Basilic'),
('Plat', 'Sushi Mix', 15.00, '600', 'Riz, Saumon, Thon, Avocat'),
('Plat', 'Burger Classic', 10.00, '900', 'Pain, Boeuf, Salade, Fromage'),
('Dessert', 'Tiramisu', 6.00, '450', 'Mascarpone, Cafe, Cacao'),
('Plat', 'Curry Poulet', 13.50, '700', 'Poulet, Riz, Epices, Lait de coco'),
('Plat', 'Tacos Boeuf', 9.00, '650', 'Tortilla, Boeuf, Fromage, Sauce'),
('Plat', 'Kebab', 8.00, '750', 'Pain, Viande, Salade, Sauce blanche'),
('Plat', 'Pates Carbonara', 11.00, '850', 'Pates, Oeuf, Lardons, Parmesan'),
('Plat', 'Saumon Grille', 16.00, '500', 'Saumon, Citron, Legumes');

INSERT INTO order_ (user_id, dish_id, order_id, order_quantity, order_finalSum, order_date, order_hour, order_table, order_AdressBill) VALUES
(1, 2, 'CMD001', 1, 24.00, '2024-01-10', '12:30:00', 5, '12 Rue de Paris'),
(2, 2, 'CMD001', 1, 24.00, '2024-01-10', '12:31:00', 5, '12 Rue de Paris'),
(4, 1, 'CMD002', 1, 22.00, '2024-01-11', '13:10:00', 3, '5 Avenue Rome'),
(6, 6, 'CMD002', 1, 22.00, '2024-01-11', '13:00:00', 3, '5 Avenue Rome'),
(8, 8, 'CMD003', 1, 19.00, '2024-01-12', '19:41:00', 7, '9 Rue Ankara'),
(10, 9, 'CMD003', 1, 19.00, '2024-01-12', '19:45:00', 7, '9 Rue Ankara'),
(1, 5, 'CMD004', 1, 21.00, '2024-01-13', '20:15:00', 2, '12 Rue de Paris'),
(2, 3, 'CMD004', 1, 21.00, '2024-01-13', '20:16:00', 2, '12 Rue de Paris'),
(6, 7, 'CMD005', 1, 25.00, '2024-01-14', '21:00:00', 8, '15 Rue Delhi'),
(8, 10, 'CMD005', 1, 25.00, '2024-01-14', '21:10:00', 8, '15 Rue Delhi');

INSERT INTO serve (user_id, user_id_1) VALUES
(3, 1),
(3, 2),
(5, 4),
(5, 6),
(7, 8),
(7, 10),
(9, 1),
(9, 6),
(3, 4),
(5, 8);